const fs = require('fs');
const path = require('path');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');

const app = require('../src/app');
const { env } = require('../src/config/env');
const { User } = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const { MaintenanceWorker } = require('../src/models/MaintenanceWorker');
const { Complaint } = require('../src/models/Complaint');
const { escalateOverdueComplaints } = require('../src/services/complaintEscalationCron');

const STRONG_PASSWORD = 'Password@123!';
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');

async function createUserAndLogin({
  name = 'Test User',
  email,
  role = 'student',
  hostelBlock = 'Boys-A',
  hostelBlocks = [],
} = {}) {
  const passwordHash = await bcrypt.hash(STRONG_PASSWORD, 12);
  const user = await User.create({
    name,
    email,
    passwordHash,
    role,
    hostelBlock,
    hostelBlocks,
    isActive: true,
    emailVerified: true,
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .set('X-Client', 'mobile')
    .send({ email, password: STRONG_PASSWORD });

  return {
    user,
    token: loginRes.body.data.accessToken,
  };
}

async function createJpegWithExif() {
  return sharp({
    create: { width: 20, height: 20, channels: 3, background: { r: 10, g: 120, b: 200 } },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'SecretPhoneGPS' },
      IFD3: { GPSLatitudeRef: 'N', GPSLongitudeRef: 'E' },
    })
    .toBuffer();
}

describe('Phase 2 — Hostel Complaints & Private Photo Pipeline', () => {
  afterEach(async () => {
    await fs.promises.rm(UPLOADS_DIR, { recursive: true, force: true }).catch(() => {});
  });

  test('Student isolation, hostelBlock scoping for wardens, and admin global visibility', async () => {
    const studentA = await createUserAndLogin({
      email: 'studA@college.edu',
      role: 'student',
      hostelBlock: 'Boys-A',
    });
    const studentB = await createUserAndLogin({
      email: 'studB@college.edu',
      role: 'student',
      hostelBlock: 'Girls-B',
    });
    const wardenBoys = await createUserAndLogin({
      email: 'wardenBoys@college.edu',
      role: 'warden',
      hostelBlocks: ['Boys-A'],
    });
    const wardenGirls = await createUserAndLogin({
      email: 'wardenGirls@college.edu',
      role: 'warden',
      hostelBlocks: ['Girls-B'],
    });
    const admin = await createUserAndLogin({
      email: 'adminP2@college.edu',
      role: 'admin',
    });

    // Student A cannot file for Girls-B
    const wrongBlockRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${studentA.token}`)
      .field('title', 'Tap leaking')
      .field('category', 'Plumbing')
      .field('hostelBlock', 'Girls-B')
      .field('roomNumber', '101')
      .field('description', 'Water leaking near basin');
    expect(wrongBlockRes.status).toBe(403);

    // Student A files for Boys-A with a photo
    const jpegBuf = await createJpegWithExif();
    const createRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${studentA.token}`)
      .field('title', 'Ceiling fan spark')
      .field('category', 'Electrical')
      .field('roomNumber', '204')
      .field('priority', 'high')
      .field('description', 'Fan regulator sparking intermittently')
      .attach('photos', jpegBuf, 'fan.jpg');
    expect(createRes.status).toBe(201);
    const complaintA = createRes.body.data.complaint;
    expect(complaintA.photos).toHaveLength(1);
    const fileId = complaintA.photos[0].fileId;

    // Student B cannot view Student A's complaint or photo
    const otherStudentDetail = await request(app)
      .get(`/api/complaints/${complaintA._id}`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expect(otherStudentDetail.status).toBe(403);

    const otherStudentPhoto = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expect(otherStudentPhoto.status).toBe(403);

    // Warden of Girls-B gets empty queue for Boys-A and 403 on detail/photo
    const girlsQueueRes = await request(app)
      .get('/api/complaints/queue?block=Boys-A')
      .set('Authorization', `Bearer ${wardenGirls.token}`);
    expect(girlsQueueRes.status).toBe(200);
    expect(girlsQueueRes.body.data.complaints).toHaveLength(0);

    const girlsDetailRes = await request(app)
      .get(`/api/complaints/${complaintA._id}`)
      .set('Authorization', `Bearer ${wardenGirls.token}`);
    expect(girlsDetailRes.status).toBe(403);

    const girlsPhotoRes = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${wardenGirls.token}`);
    expect(girlsPhotoRes.status).toBe(403);

    // Warden of Boys-A sees complaint and can fetch photo
    const boysQueueRes = await request(app)
      .get('/api/complaints/queue')
      .set('Authorization', `Bearer ${wardenBoys.token}`);
    expect(boysQueueRes.status).toBe(200);
    expect(boysQueueRes.body.data.complaints).toHaveLength(1);

    const boysPhotoRes = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${wardenBoys.token}`);
    expect(boysPhotoRes.status).toBe(200);

    // Admin sees all complaints and photo
    const adminQueueRes = await request(app)
      .get('/api/complaints/queue')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminQueueRes.status).toBe(200);
    expect(adminQueueRes.body.data.complaints).toHaveLength(1);

    const adminPhotoRes = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminPhotoRes.status).toBe(200);
  });

  test('Spoofed .jpg non-image bytes are rejected, EXIF GPS is stripped, and unauthenticated file request returns 401', async () => {
    const student = await createUserAndLogin({
      email: 'uploadcheck@college.edu',
      role: 'student',
      hostelBlock: 'Block-1',
    });

    // 1. Spoofed .jpg containing plain text bytes must be rejected
    const fakeJpg = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    const badFileRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Door lock broken')
      .field('category', 'Carpentry')
      .field('roomNumber', '12')
      .field('description', 'Main door latch is stuck')
      .attach('photos', fakeJpg, 'exploit.jpg');
    expect(badFileRes.status).toBe(400);

    // 2. Real JPEG with EXIF/GPS has metadata stripped after upload (also verify GridFS driver works)
    const previousDriver = env.STORAGE_DRIVER;
    env.STORAGE_DRIVER = 'gridfs';
    try {
      const exifBuf = await createJpegWithExif();
      const inputMeta = await sharp(exifBuf).metadata();
      expect(inputMeta.exif).toBeDefined();

      const okRes = await request(app)
        .post('/api/complaints')
        .set('Authorization', `Bearer ${student.token}`)
        .field('title', 'Window glass crack')
        .field('category', 'Carpentry')
        .field('roomNumber', '15')
        .field('description', 'Window pane cracked near bed')
        .attach('photos', exifBuf, 'window.jpg');
      expect(okRes.status).toBe(201);

      const fileId = okRes.body.data.complaint.photos[0].fileId;

      // Unauthenticated request returns 401
      const unauthFileRes = await request(app).get(`/api/files/${fileId}`);
      expect(unauthFileRes.status).toBe(401);

      // Authenticated fetch returns re-encoded JPEG without EXIF/GPS
      const authFileRes = await request(app)
        .get(`/api/files/${fileId}`)
        .set('Authorization', `Bearer ${student.token}`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        });
      expect(authFileRes.status).toBe(200);
      const outputMeta = await sharp(authFileRes.body).metadata();
      expect(outputMeta.exif).toBeUndefined();
      expect(authFileRes.body.toString('latin1')).not.toContain('SecretPhoneGPS');
    } finally {
      env.STORAGE_DRIVER = previousDriver;
    }
  });

  test('Duplicate detection, invalid status transitions, reopen window, single rating, worker stats, and audit logs', async () => {
    const student = await createUserAndLogin({
      email: 'flowstud@college.edu',
      role: 'student',
      hostelBlock: 'Block-C',
    });
    const admin = await createUserAndLogin({
      email: 'flowadmin@college.edu',
      role: 'admin',
    });

    const unverifiedWorker = await MaintenanceWorker.create({
      trade: 'plumbing' === 'plumbing' ? 'plumber' : 'other',
      name: 'Unverified Plumber',
      phone: '+91-9000033333',
      consentGiven: true,
      isVerified: false,
    });

    const verifiedWorker = await MaintenanceWorker.create({
      trade: 'plumber',
      name: 'Verified Plumber',
      phone: '+91-9000044444',
      consentGiven: true,
      consentRecordedBy: admin.user._id,
      isVerified: true,
      verifiedBy: admin.user._id,
      verifiedAt: new Date(),
    });

    // 1. Create complaint
    const c1Res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Pipe burst under sink')
      .field('category', 'Plumbing')
      .field('roomNumber', '302')
      .field('description', 'Continuous leak under washbasin');
    expect(c1Res.status).toBe(201);
    const complaintId = c1Res.body.data.complaint._id;

    // 2. Duplicate within 24h returns 409 with existingComplaintId unless confirmDuplicate=true
    const dupRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Same pipe burst')
      .field('category', 'Plumbing')
      .field('roomNumber', '302')
      .field('description', 'Still leaking heavily');
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.data.existingComplaintId).toBe(complaintId);

    const confirmDupRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Second sink also leaking')
      .field('category', 'Plumbing')
      .field('roomNumber', '302')
      .field('description', 'Confirmed separate fixture')
      .field('confirmDuplicate', 'true');
    expect(confirmDupRes.status).toBe(201);

    // 3. Cannot assign unverified worker
    const badAssignRes = await request(app)
      .patch(`/api/complaints/${complaintId}/assign`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ workerId: unverifiedWorker._id });
    expect(badAssignRes.status).toBe(400);

    // 4. Cannot jump directly from open -> resolved
    const badTransitionRes = await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'resolved' });
    expect(badTransitionRes.status).toBe(400);

    // 5. Assign verified worker (creates AuditLog) -> in_progress -> resolved
    const assignRes = await request(app)
      .patch(`/api/complaints/${complaintId}/assign`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ workerId: verifiedWorker._id });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.complaint.status).toBe('assigned');

    const assignAudit = await AuditLog.findOne({
      action: 'COMPLAINT_ASSIGNED',
      targetId: complaintId,
    });
    expect(assignAudit).toBeTruthy();

    const progressRes = await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'in_progress' });
    expect(progressRes.status).toBe(200);

    const resolveRes = await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'resolved' });
    expect(resolveRes.status).toBe(200);

    // 6. Reopen once within 7 days works; reopening again after re-resolving fails
    const reopenRes = await request(app)
      .post(`/api/complaints/${complaintId}/reopen`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ note: 'Still dripping' });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.complaint.status).toBe('reopened');

    await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'resolved' });

    const secondReopenRes = await request(app)
      .post(`/api/complaints/${complaintId}/reopen`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ note: 'Second reopen attempt' });
    expect(secondReopenRes.status).toBe(400);

    // Expired 7-day reopen window check on second complaint
    const c2Id = confirmDupRes.body.data.complaint._id;
    await request(app)
      .patch(`/api/complaints/${c2Id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'in_progress' });
    await request(app)
      .patch(`/api/complaints/${c2Id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'resolved' });

    await Complaint.collection.updateOne(
      { _id: (await Complaint.findById(c2Id))._id },
      { $set: { resolvedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } }
    );
    const expiredReopenRes = await request(app)
      .post(`/api/complaints/${c2Id}/reopen`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ note: 'Too late' });
    expect(expiredReopenRes.status).toBe(400);

    // 7. Rating allowed once and updates worker averageRating + completedJobsCount
    const rateRes = await request(app)
      .post(`/api/complaints/${complaintId}/rate`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ stars: 4, comment: 'Fixed well' });
    expect(rateRes.status).toBe(200);

    const doubleRateRes = await request(app)
      .post(`/api/complaints/${complaintId}/rate`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ stars: 5 });
    expect(doubleRateRes.status).toBe(409);

    const updatedWorker = await MaintenanceWorker.findById(verifiedWorker._id);
    expect(updatedWorker.averageRating).toBe(4);
    expect(updatedWorker.ratingCount).toBe(1);
    expect(updatedWorker.completedJobsCount).toBe(1);
  });

  test('Overdue (>72h) filter and escalation cleanup cron work correctly', async () => {
    const student = await createUserAndLogin({
      email: 'overdue@college.edu',
      role: 'student',
      hostelBlock: 'Block-D',
    });
    const warden = await createUserAndLogin({
      email: 'overduewarden@college.edu',
      role: 'warden',
      hostelBlocks: ['Block-D'],
    });

    const oldRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Old unresolved issue')
      .field('category', 'Masonry')
      .field('roomNumber', '401')
      .field('description', 'Wall plaster peeling');
    const oldId = oldRes.body.data.complaint._id;

    const freshRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Fresh issue')
      .field('category', 'Cleaning')
      .field('roomNumber', '402')
      .field('description', 'Corridor needs sweeping');
    const freshId = freshRes.body.data.complaint._id;

    // Backdate the first complaint to 80 hours ago
    const oldDoc = await Complaint.findById(oldId);
    await Complaint.collection.updateOne(
      { _id: oldDoc._id },
      { $set: { createdAt: new Date(Date.now() - 80 * 60 * 60 * 1000) } }
    );

    const overdueQueue = await request(app)
      .get('/api/complaints/queue?overdue=true')
      .set('Authorization', `Bearer ${warden.token}`);
    expect(overdueQueue.status).toBe(200);
    expect(overdueQueue.body.data.complaints).toHaveLength(1);
    expect(overdueQueue.body.data.complaints[0]._id).toBe(oldId);
    expect(overdueQueue.body.data.complaints[0].isOverdue).toBe(true);

    const notOverdueQueue = await request(app)
      .get('/api/complaints/queue?overdue=false')
      .set('Authorization', `Bearer ${warden.token}`);
    expect(notOverdueQueue.status).toBe(200);
    expect(notOverdueQueue.body.data.complaints).toHaveLength(1);
    expect(notOverdueQueue.body.data.complaints[0]._id).toBe(freshId);

    // Cleanup cron stamps escalatedAt on overdue complaint only
    const modified = await escalateOverdueComplaints();
    expect(modified).toBe(1);

    const escalatedDoc = await Complaint.findById(oldId);
    const freshDoc = await Complaint.findById(freshId);
    expect(escalatedDoc.escalatedAt).toBeTruthy();
    expect(freshDoc.escalatedAt).toBeNull();
  });
});
