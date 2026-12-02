const request = require('supertest');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');

const app = require('../src/app');
const { env } = require('../src/config/env');
const { User } = require('../src/models/User');
const { HostelBlock } = require('../src/models/HostelBlock');
const { HostelAllocation } = require('../src/models/HostelAllocation');
const { AllocationImport } = require('../src/models/AllocationImport');
const { WardenAssignment } = require('../src/models/WardenAssignment');
const { HostelSettings, DEFAULT_COMPLAINT_SLA, getHostelSettings } = require('../src/models/HostelSettings');
const { Complaint } = require('../src/models/Complaint');
const { Notification } = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const { generateVerificationToken, signAccessToken } = require('../src/utils/tokens');
const { escalateOverdueComplaints } = require('../src/services/complaintEscalationCron');
const { migrateHostelScope } = require('../scripts/migrateHostelScope');

const STRONG_PASSWORD = 'Password@123!';
let cachedHash = null;

async function createUser({
  name = 'Test User',
  email,
  role = 'student',
  rollNumber = '',
  allocationStatus = 'legacy',
  hostelBlock = '',
  hostelBlocks = [],
  isActive = true,
  emailVerified = true,
} = {}) {
  if (!cachedHash) {
    cachedHash = await bcrypt.hash(STRONG_PASSWORD, 12);
  }
  const user = await User.create({
    name,
    email,
    passwordHash: cachedHash,
    role,
    rollNumber,
    allocationStatus,
    hostelBlock,
    hostelBlocks,
    isActive,
    emailVerified,
  });
  return { user, token: signAccessToken(user) };
}

async function createTestPng() {
  return sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 30, g: 90, b: 200 } },
  })
    .png()
    .toBuffer();
}

describe('Sub-Phase H1 — Hostel Structure, Warden Scope & Reliable Complaints', () => {
  test('Registration rollNumber validation, email verification auto-link, unlinked student blocked from hostel features, and manual link/unlink/deactivate', async () => {
    const admin = await createUser({ name: 'Admin', email: 'h1admin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'Boys-H1', hostelType: 'boys', active: true });

    // Pre-create allocation for 24CS101
    const alloc = await HostelAllocation.create({
      rollNumber: '24CS101',
      name: 'Arjun Student',
      level: 'UG',
      course: 'B.Sc CS',
      hostelType: 'boys',
      blockId: boysBlock._id,
      roomNumber: '105',
      roomType: 'standard',
      academicYear: env.CURRENT_ACADEMIC_YEAR,
      active: true,
    });

    // Invalid rollNumber rejected by zod
    const badRollRes = await request(app).post('/api/auth/register').send({
      name: 'Bad Roll',
      email: 'badroll@college.edu',
      password: STRONG_PASSWORD,
      rollNumber: '!',
    });
    expect(badRollRes.status).toBe(400);

    // 1. Register student WITH matching rollNumber
    const regLinked = await request(app).post('/api/auth/register').send({
      name: 'Arjun Student',
      email: 'arjun.h1@college.edu',
      password: STRONG_PASSWORD,
      rollNumber: '24cs101',
      hostelBlock: 'FAKE-BLOCK',
    });
    expect(regLinked.status).toBe(201);
    expect(regLinked.body.data.user.rollNumber).toBe('24CS101');
    expect(regLinked.body.data.user.allocationStatus).toBe('pending');
    expect(regLinked.body.data.user.hostelBlock).toBe(''); // student cannot self-set block

    // Verify email -> auto-links to matching HostelAllocation
    const userDoc1 = await User.findOne({ email: 'arjun.h1@college.edu' }).select(
      '+verificationTokenHash +verificationExpiresAt'
    );
    const { rawToken, tokenHash, expiresAt } = generateVerificationToken();
    userDoc1.verificationTokenHash = tokenHash;
    userDoc1.verificationExpiresAt = expiresAt;
    await userDoc1.save();

    const verifyRes = await request(app).post('/api/auth/verify-email').send({ token: rawToken });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.allocationStatus).toBe('linked');
    expect(verifyRes.body.data.user.hostelBlock).toBe('Boys-H1');
    expect(verifyRes.body.data.user.roomNumber).toBe('105');
    expect(verifyRes.body.data.user.level).toBe('UG');
    expect(verifyRes.body.data.user.hostelType).toBe('boys');

    // 2. Register student WITHOUT matching allocation -> pending allocation
    const regPending = await request(app).post('/api/auth/register').send({
      name: 'Pending Student',
      email: 'pending.h1@college.edu',
      password: STRONG_PASSWORD,
      rollNumber: '24CS999',
    });
    expect(regPending.status).toBe(201);

    const userDoc2 = await User.findOne({ email: 'pending.h1@college.edu' }).select(
      '+verificationTokenHash +verificationExpiresAt'
    );
    const tok2 = generateVerificationToken();
    userDoc2.verificationTokenHash = tok2.tokenHash;
    userDoc2.verificationExpiresAt = tok2.expiresAt;
    await userDoc2.save();

    await request(app).post('/api/auth/verify-email').send({ token: tok2.rawToken });

    // Pending student CAN sign in
    const pendingLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Client', 'mobile')
      .send({ email: 'pending.h1@college.edu', password: STRONG_PASSWORD });
    expect(pendingLogin.status).toBe(200);
    expect(pendingLogin.body.data.user.allocationStatus).toBe('pending');
    const pendingToken = pendingLogin.body.data.accessToken;

    // Pending student is BLOCKED from hostel features (complaints)
    const blockedMy = await request(app)
      .get('/api/complaints/my')
      .set('Authorization', `Bearer ${pendingToken}`);
    expect(blockedMy.status).toBe(403);

    const blockedCreate = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({
        title: 'Light broken',
        category: 'Electrical',
        roomNumber: '101',
        description: 'Tube light flickering',
      });
    expect(blockedCreate.status).toBe(403);

    // Unlink Arjun's allocation -> Arjun becomes pending and is blocked too
    const unlinkRes = await request(app)
      .post(`/api/hostel/allocations/${alloc._id}/unlink`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(unlinkRes.status).toBe(200);

    const arjunLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Client', 'mobile')
      .send({ email: 'arjun.h1@college.edu', password: STRONG_PASSWORD });
    expect(arjunLogin.body.data.user.allocationStatus).toBe('pending');

    const arjunBlocked = await request(app)
      .get('/api/complaints/my')
      .set('Authorization', `Bearer ${arjunLogin.body.data.accessToken}`);
    expect(arjunBlocked.status).toBe(403);

    // Manual link Arjun back -> succeeds, then deactivate -> blocked again
    const linkRes = await request(app)
      .post(`/api/hostel/allocations/${alloc._id}/link`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ email: 'arjun.h1@college.edu' });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.data.allocation.userId.email).toBe('arjun.h1@college.edu');

    const arjunOk = await request(app)
      .get('/api/complaints/my')
      .set('Authorization', `Bearer ${arjunLogin.body.data.accessToken}`);
    expect(arjunOk.status).toBe(200);

    const deactRes = await request(app)
      .patch(`/api/hostel/allocations/${alloc._id}/active`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ active: false });
    expect(deactRes.status).toBe(200);

    const arjunBlockedAfterDeact = await request(app)
      .get('/api/complaints/my')
      .set('Authorization', `Bearer ${arjunLogin.body.data.accessToken}`);
    expect(arjunBlockedAfterDeact.status).toBe(403);
  });

  test('Student cannot edit block or room via profile or complaint submission', async () => {
    const admin = await createUser({ name: 'Admin', email: 'editadmin@college.edu', role: 'admin' });
    const block = await HostelBlock.create({ name: 'Block-Alpha', hostelType: 'boys', active: true });
    const student = await createUser({
      name: 'Ravi',
      email: 'ravi.edit@college.edu',
      role: 'student',
      rollNumber: '24CS201',
      allocationStatus: 'pending',
    });

    const alloc = await HostelAllocation.create({
      rollNumber: '24CS201',
      name: 'Ravi',
      level: 'UG',
      course: 'CSE',
      hostelType: 'boys',
      blockId: block._id,
      roomNumber: '310',
      roomType: 'standard',
      academicYear: env.CURRENT_ACADEMIC_YEAR,
      active: true,
    });

    await request(app)
      .post(`/api/hostel/allocations/${alloc._id}/link`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ userId: student.user._id });

    // Strict profile schema rejects hostelBlock or roomNumber edits
    const profileSpoof = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ name: 'Ravi K', roomNumber: '999' });
    expect(profileSpoof.status).toBe(400);

    // Complaint submission rejects overriding roomNumber or hostelBlock
    const spoofRoomRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        title: 'Water leakage',
        category: 'Plumbing',
        roomNumber: '999',
        description: 'Pipe leaking near balcony',
      });
    expect(spoofRoomRes.status).toBe(403);

    const spoofBlockRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        title: 'Water leakage',
        category: 'Plumbing',
        hostelBlock: 'Other-Block',
        description: 'Pipe leaking near balcony',
      });
    expect(spoofBlockRes.status).toBe(403);

    // Filing without overriding uses allocation block and roomNumber
    const validRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        title: 'Switchboard loose',
        category: 'Electrical',
        description: 'Switchboard sparking when plugging charger',
      });
    expect(validRes.status).toBe(201);
    expect(validRes.body.data.complaint.hostelBlock).toBe('Block-Alpha');
    expect(validRes.body.data.complaint.roomNumber).toBe('310');
    expect(validRes.body.data.complaint.level).toBe('UG');
    expect(validRes.body.data.complaint.hostelType).toBe('boys');
  });

  test('Cross-scope isolation (boys vs girls, UG vs PG, complaint queue, detail, photo, and students) and leave delegation', async () => {
    const admin = await createUser({ name: 'Admin', email: 'scopeadmin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'Boys-Block-1', hostelType: 'boys', active: true });
    const girlsBlock = await HostelBlock.create({ name: 'Girls-Block-1', hostelType: 'girls', active: true });

    const wardenBoysUg = await createUser({ name: 'Boys UG Warden', email: 'w.bug@college.edu', role: 'warden' });
    const wardenBoysPg = await createUser({ name: 'Boys PG Warden', email: 'w.bpg@college.edu', role: 'warden' });
    const wardenGirlsUg = await createUser({ name: 'Girls UG Warden', email: 'w.gug@college.edu', role: 'warden' });
    const wardenDelegate = await createUser({ name: 'Boys Delegate', email: 'w.bdel@college.edu', role: 'warden' });

    // Primary assignment for Boys-Block-1 UG, separate assignment for Boys-Block-1 PG, and Girls-Block-1 UG
    const assignBoysUg = await WardenAssignment.create({
      wardenId: wardenBoysUg.user._id,
      blockIds: [boysBlock._id],
      levels: ['UG'],
      role: 'primary',
    });
    await WardenAssignment.create({
      wardenId: wardenBoysPg.user._id,
      blockIds: [boysBlock._id],
      levels: ['PG'],
      role: 'primary',
    });
    await WardenAssignment.create({
      wardenId: wardenGirlsUg.user._id,
      blockIds: [girlsBlock._id],
      levels: ['UG'],
      role: 'primary',
    });

    // Cannot mix boys and girls blocks in one assignment
    const mixedAssignRes = await request(app)
      .post('/api/hostel/warden-assignments')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        wardenId: wardenDelegate.user._id,
        blockIds: [boysBlock._id, girlsBlock._id],
        levels: ['UG'],
        role: 'primary',
      });
    expect(mixedAssignRes.status).toBe(400);

    // Create UG boys student and PG boys student in SAME Boys-Block-1, plus UG girls student
    const studBoysUg = await createUser({ name: 'Boys UG Student', email: 's.bug@college.edu', role: 'student', rollNumber: 'UGB01' });
    const studBoysPg = await createUser({ name: 'Boys PG Student', email: 's.bpg@college.edu', role: 'student', rollNumber: 'PGB01' });
    const studGirlsUg = await createUser({ name: 'Girls UG Student', email: 's.gug@college.edu', role: 'student', rollNumber: 'UGG01' });

    const a1 = await HostelAllocation.create({
      rollNumber: 'UGB01',
      name: 'Boys UG Student',
      level: 'UG',
      hostelType: 'boys',
      blockId: boysBlock._id,
      roomNumber: '101',
      academicYear: env.CURRENT_ACADEMIC_YEAR,
    });
    const a2 = await HostelAllocation.create({
      rollNumber: 'PGB01',
      name: 'Boys PG Student',
      level: 'PG',
      hostelType: 'boys',
      blockId: boysBlock._id,
      roomNumber: '201',
      roomType: 'pg_laptop',
      academicYear: env.CURRENT_ACADEMIC_YEAR,
    });
    const a3 = await HostelAllocation.create({
      rollNumber: 'UGG01',
      name: 'Girls UG Student',
      level: 'UG',
      hostelType: 'girls',
      blockId: girlsBlock._id,
      roomNumber: '102',
      academicYear: env.CURRENT_ACADEMIC_YEAR,
    });

    await request(app).post(`/api/hostel/allocations/${a1._id}/link`).set('Authorization', `Bearer ${admin.token}`).send({ userId: studBoysUg.user._id });
    await request(app).post(`/api/hostel/allocations/${a2._id}/link`).set('Authorization', `Bearer ${admin.token}`).send({ userId: studBoysPg.user._id });
    await request(app).post(`/api/hostel/allocations/${a3._id}/link`).set('Authorization', `Bearer ${admin.token}`).send({ userId: studGirlsUg.user._id });

    // Boys UG student files complaint with photo
    const pngBuf = await createTestPng();
    const ugCompRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${studBoysUg.token}`)
      .field('title', 'Fan broken UG')
      .field('category', 'Electrical')
      .field('priority', 'high')
      .field('description', 'Ceiling fan not running')
      .attach('photos', pngBuf, 'fan.png');
    expect(ugCompRes.status).toBe(201);
    const ugComplaint = ugCompRes.body.data.complaint;
    const fileId = ugComplaint.photos[0].fileId;
    expect(String(ugComplaint.currentOwnerId._id)).toBe(String(wardenBoysUg.user._id));

    // Boys PG warden (same block, different level) gets EMPTY queue and 403 on detail & photo
    const pgQueue = await request(app)
      .get('/api/complaints/queue')
      .set('Authorization', `Bearer ${wardenBoysPg.token}`);
    expect(pgQueue.status).toBe(200);
    expect(pgQueue.body.data.complaints).toHaveLength(0);

    const pgDetail = await request(app)
      .get(`/api/complaints/${ugComplaint._id}`)
      .set('Authorization', `Bearer ${wardenBoysPg.token}`);
    expect(pgDetail.status).toBe(403);

    const pgPhoto = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${wardenBoysPg.token}`);
    expect(pgPhoto.status).toBe(403);

    // Girls UG warden (same level, different hostelType/block) gets EMPTY queue and 403
    const girlsQueue = await request(app)
      .get('/api/complaints/queue')
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`);
    expect(girlsQueue.status).toBe(200);
    expect(girlsQueue.body.data.complaints).toHaveLength(0);

    const girlsDetail = await request(app)
      .get(`/api/complaints/${ugComplaint._id}`)
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`);
    expect(girlsDetail.status).toBe(403);

    const girlsPhoto = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`);
    expect(girlsPhoto.status).toBe(403);

    // Scoped students check: Boys UG warden sees only UGB01, not PGB01 or UGG01
    const scopedStudents = await request(app)
      .get('/api/hostel/warden/students')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(scopedStudents.status).toBe(200);
    expect(scopedStudents.body.data.students).toHaveLength(1);
    expect(scopedStudents.body.data.students[0].rollNumber).toBe('UGB01');

    // Delegate warden has NO access before leave
    const delBefore = await request(app)
      .get(`/api/complaints/${ugComplaint._id}`)
      .set('Authorization', `Bearer ${wardenDelegate.token}`);
    expect(delBefore.status).toBe(403);

    // Boys UG warden goes on leave and delegates to wardenDelegate
    const leaveRes = await request(app)
      .patch(`/api/hostel/warden/assignments/${assignBoysUg._id}/leave`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({
        onLeave: true,
        onLeaveFrom: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        onLeaveTo: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        delegateToId: wardenDelegate.user._id,
      });
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data.assignment.isCurrentlyOnLeave).toBe(true);

    // Cannot delegate to a girls warden
    const badDelegateRes = await request(app)
      .patch(`/api/hostel/warden/assignments/${assignBoysUg._id}/leave`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({
        onLeave: true,
        onLeaveFrom: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        onLeaveTo: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        delegateToId: wardenGirlsUg.user._id,
      });
    expect(badDelegateRes.status).toBe(400);

    // Delegate now sees the delegated block+level in queue, detail, photo, and receives NEW complaints!
    const delQueue = await request(app)
      .get('/api/complaints/queue')
      .set('Authorization', `Bearer ${wardenDelegate.token}`);
    expect(delQueue.status).toBe(200);
    expect(delQueue.body.data.complaints).toHaveLength(1);

    const delPhoto = await request(app)
      .get(`/api/files/${fileId}`)
      .set('Authorization', `Bearer ${wardenDelegate.token}`);
    expect(delPhoto.status).toBe(200);

    // New complaint filed during primary warden's leave routes directly to delegate
    const newDuringLeave = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${studBoysUg.token}`)
      .send({
        title: 'Window latch stuck',
        category: 'Carpentry',
        description: 'Cannot close window properly',
      });
    expect(newDuringLeave.status).toBe(201);
    expect(String(newDuringLeave.body.data.complaint.currentOwnerId._id)).toBe(
      String(wardenDelegate.user._id)
    );
    expect(newDuringLeave.body.data.complaint.escalationLevel).toBe(0);
  });

  test('Lazy escalation without cron, cron idempotency + notifications, acknowledge, nudge limit, confirmation & 3-day auto-close, and warden today dashboard', async () => {
    // Verify HostelSettings returns code defaults without any seeded DB document
    const defaultSettings = await getHostelSettings('boys');
    expect(defaultSettings.isDefault).toBe(true);
    expect(defaultSettings.complaintSla.urgent).toEqual(DEFAULT_COMPLAINT_SLA.urgent);
    expect(await HostelSettings.countDocuments({})).toBe(0);

    const admin = await createUser({ name: 'Office Admin', email: 'slaadmin@college.edu', role: 'admin' });
    const block = await HostelBlock.create({ name: 'Boys-SLA', hostelType: 'boys', active: true });
    const primaryWarden = await createUser({ name: 'Primary Warden', email: 'pwarden@college.edu', role: 'warden' });
    const backupWarden = await createUser({ name: 'Backup Warden', email: 'bwarden@college.edu', role: 'warden' });
    const student = await createUser({ name: 'Suresh', email: 'suresh.sla@college.edu', role: 'student', rollNumber: 'SLA001' });

    await WardenAssignment.create({
      wardenId: primaryWarden.user._id,
      blockIds: [block._id],
      levels: ['UG'],
      role: 'primary',
    });
    await WardenAssignment.create({
      wardenId: backupWarden.user._id,
      blockIds: [block._id],
      levels: ['UG'],
      role: 'backup',
    });

    const alloc = await HostelAllocation.create({
      rollNumber: 'SLA001',
      name: 'Suresh',
      level: 'UG',
      hostelType: 'boys',
      blockId: block._id,
      roomNumber: '112',
      academicYear: env.CURRENT_ACADEMIC_YEAR,
    });
    await request(app)
      .post(`/api/hostel/allocations/${alloc._id}/link`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ userId: student.user._id });

    // Create urgent complaint (default ack = 30m, resolve = 4h)
    const compRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        title: 'Main fuse trip',
        category: 'Electrical',
        priority: 'urgent',
        description: 'No power in room 112',
      });
    expect(compRes.status).toBe(201);
    const complaintId = compRes.body.data.complaint._id;
    expect(compRes.body.data.complaint.escalationLevel).toBe(0);
    expect(String(compRes.body.data.complaint.currentOwnerId._id)).toBe(
      String(primaryWarden.user._id)
    );

    // 1. Nudge works once, then second nudge within 24h returns 429
    const nudge1 = await request(app)
      .post(`/api/complaints/${complaintId}/nudge`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(nudge1.status).toBe(200);
    expect(nudge1.body.data.complaint.nudgeCount).toBe(1);

    const nudge2 = await request(app)
      .post(`/api/complaints/${complaintId}/nudge`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(nudge2.status).toBe(429);

    // 2. Simulate missed ack SLA (backdate ackDueAt) WITHOUT running cron -> lazy escalation to backup (level 1)
    await Complaint.collection.updateOne(
      { _id: (await Complaint.findById(complaintId))._id },
      { $set: { ackDueAt: new Date(Date.now() - 10 * 60 * 1000) } }
    );

    const lazyAckView = await request(app)
      .get(`/api/complaints/${complaintId}`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(lazyAckView.status).toBe(200);
    expect(lazyAckView.body.data.complaint.escalationLevel).toBe(1);
    expect(String(lazyAckView.body.data.complaint.currentOwnerId._id)).toBe(
      String(backupWarden.user._id)
    );
    expect(lazyAckView.body.data.complaint.ackOverdue).toBe(true);

    // Run cron cleanup -> persists level 1 escalation and notifies backup warden & student; second run is idempotent (0 modified)
    const mod1 = await escalateOverdueComplaints();
    expect(mod1).toBe(1);
    const mod2 = await escalateOverdueComplaints();
    expect(mod2).toBe(0);

    const backupNotifs = await Notification.find({
      userId: backupWarden.user._id,
      refId: complaintId,
    });
    expect(backupNotifs.length).toBe(1);

    // 3. Simulate missed resolution SLA + >7 days open -> lazy escalation to admin (level 2) & stale flag WITHOUT cron
    await Complaint.collection.updateOne(
      { _id: (await Complaint.findById(complaintId))._id },
      {
        $set: {
          resolveDueAt: new Date(Date.now() - 60 * 60 * 1000),
          createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        },
      }
    );

    const lazyResView = await request(app)
      .get(`/api/complaints/${complaintId}`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(lazyResView.status).toBe(200);
    expect(lazyResView.body.data.complaint.escalationLevel).toBe(2);
    expect(String(lazyResView.body.data.complaint.currentOwnerId._id)).toBe(
      String(admin.user._id)
    );
    expect(lazyResView.body.data.complaint.isStale).toBe(true);
    expect(lazyResView.body.data.complaint.isOverdue).toBe(true);

    // Warden Today dashboard reflects real counts (needingAction=1, unacknowledged=1, overdue=1, stale=1)
    const todayRes = await request(app)
      .get('/api/hostel/warden/dashboard')
      .set('Authorization', `Bearer ${primaryWarden.token}`);
    expect(todayRes.status).toBe(200);
    expect(todayRes.body.data.today.needingActionCount).toBe(1);
    expect(todayRes.body.data.today.unacknowledgedCount).toBe(1);
    expect(todayRes.body.data.today.overdueCount).toBe(1);
    expect(todayRes.body.data.today.staleCount).toBe(1);

    // Acknowledge sets acknowledgedAt
    const ackRes = await request(app)
      .patch(`/api/complaints/${complaintId}/acknowledge`)
      .set('Authorization', `Bearer ${primaryWarden.token}`)
      .send({ note: 'On it' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.complaint.acknowledgedAt).toBeTruthy();

    // Warden moves to in_progress -> resolved; warden CANNOT directly close
    await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${primaryWarden.token}`)
      .send({ status: 'in_progress' });
    await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${primaryWarden.token}`)
      .send({ status: 'resolved' });

    const wardenCloseAttempt = await request(app)
      .patch(`/api/complaints/${complaintId}/status`)
      .set('Authorization', `Bearer ${primaryWarden.token}`)
      .send({ status: 'closed' });
    expect(wardenCloseAttempt.status).toBe(400);

    // Student confirms resolution -> closes cleanly
    const confirmRes = await request(app)
      .post(`/api/complaints/${complaintId}/confirm-resolution`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ note: 'Fixed properly' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.complaint.status).toBe('closed');
    expect(confirmRes.body.data.complaint.studentConfirmedAt).toBeTruthy();

    // 4. Separate complaint: auto-close after 3 days without student response (lazy AND cron)
    const comp2Res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        title: 'Bathroom tap loose',
        category: 'Plumbing',
        description: 'Tap handle loose',
      });
    const comp2Id = comp2Res.body.data.complaint._id;
    await request(app)
      .patch(`/api/complaints/${comp2Id}/status`)
      .set('Authorization', `Bearer ${primaryWarden.token}`)
      .send({ status: 'in_progress' });
    await request(app)
      .patch(`/api/complaints/${comp2Id}/status`)
      .set('Authorization', `Bearer ${primaryWarden.token}`)
      .send({ status: 'resolved' });

    await Complaint.collection.updateOne(
      { _id: (await Complaint.findById(comp2Id))._id },
      { $set: { resolvedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) } }
    );

    // Lazy query already shows closed + auto-close note without cron
    const lazyAutoClose = await request(app)
      .get(`/api/complaints/${comp2Id}`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(lazyAutoClose.status).toBe(200);
    expect(lazyAutoClose.body.data.complaint.status).toBe('closed');
    expect(
      lazyAutoClose.body.data.complaint.statusHistory.some((h) =>
        /auto-closed/i.test(h.note)
      )
    ).toBe(true);

    // Cron persists auto-close idempotently
    await escalateOverdueComplaints();
    const persistedClosed = await Complaint.findById(comp2Id);
    expect(persistedClosed.status).toBe('closed');
    const historyLenAfterFirstCron = persistedClosed.statusHistory.length;
    await escalateOverdueComplaints();
    const afterSecondCron = await Complaint.findById(comp2Id);
    expect(afterSecondCron.statusHistory.length).toBe(historyLenAfterFirstCron);
  });

  test('CSV allocation import validation, preview, idempotent upsert, history, audit log, and idempotent migration script', async () => {
    const admin = await createUser({ name: 'CSV Admin', email: 'csvadmin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'B-Hostel', hostelType: 'boys', active: true });
    await HostelBlock.create({ name: 'G-Hostel', hostelType: 'girls', active: true });

    // Invalid CSV: wrong hostelType for G-Hostel + duplicate rollNumber
    const badCsv = [
      'rollNumber,name,level,course,hostelType,blockName,roomNumber,roomType,academicYear',
      '24CS010,Karthik,UG,CSE,boys,G-Hostel,101,standard,2026-2027',
      '24CS010,Karthik Dup,UG,CSE,boys,B-Hostel,102,standard,2026-2027',
    ].join('\n');

    const badPreview = await request(app)
      .post('/api/hostel/allocations/import/preview')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ csvText: badCsv });
    expect(badPreview.status).toBe(200);
    expect(badPreview.body.data.preview.errors.length).toBe(2);

    const badConfirm = await request(app)
      .post('/api/hostel/allocations/import/confirm')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ csvText: badCsv });
    expect(badConfirm.status).toBe(400);

    // Valid CSV import -> creates records + history + AuditLog
    const validCsv = [
      'rollNumber,name,level,course,hostelType,blockName,roomNumber,roomType,academicYear',
      '24CS010,Karthik,UG,CSE,boys,B-Hostel,101,standard,2026-2027',
      '24PG020,Meera,PG,MCA,girls,G-Hostel,202,pg_laptop,2026-2027',
    ].join('\n');

    const confirm1 = await request(app)
      .post('/api/hostel/allocations/import/confirm')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ csvText: validCsv, fileName: 'batch1.csv' });
    expect(confirm1.status).toBe(201);
    expect(confirm1.body.data.summary.createdCount).toBe(2);
    expect(confirm1.body.data.summary.updatedCount).toBe(0);

    // Re-importing updated room for same rollNumber + academicYear upserts idempotently
    const updatedCsv = [
      'rollNumber,name,level,course,hostelType,blockName,roomNumber,roomType,academicYear',
      '24CS010,Karthik,UG,CSE,boys,B-Hostel,109,standard,2026-2027',
      '24PG020,Meera,PG,MCA,girls,G-Hostel,202,pg_laptop,2026-2027',
    ].join('\n');

    const confirm2 = await request(app)
      .post('/api/hostel/allocations/import/confirm')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ csvText: updatedCsv, fileName: 'batch2.csv' });
    expect(confirm2.status).toBe(201);
    expect(confirm2.body.data.summary.createdCount).toBe(0);
    expect(confirm2.body.data.summary.updatedCount).toBe(2);

    const totalAllocs = await HostelAllocation.countDocuments({});
    expect(totalAllocs).toBe(2);
    const karthikAlloc = await HostelAllocation.findOne({ rollNumber: '24CS010' });
    expect(karthikAlloc.roomNumber).toBe('109');

    const historyRes = await request(app)
      .get('/api/hostel/allocations/imports')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.imports).toHaveLength(2);
    expect(await AllocationImport.countDocuments({})).toBe(2);

    const importAudit = await AuditLog.findOne({ action: 'HOSTEL_ALLOCATIONS_IMPORTED' });
    expect(importAudit).toBeTruthy();

    // Migration script maps matching legacy fields idempotently without deleting legacy fields
    const legacyStud = await createUser({
      name: 'Legacy Student',
      email: 'legacystud@college.edu',
      role: 'student',
      hostelBlock: 'B-Hostel',
    });
    const legacyWarden = await createUser({
      name: 'Legacy Warden',
      email: 'legacywarden@college.edu',
      role: 'warden',
      hostelBlocks: ['B-Hostel', 'Unknown-Block'],
    });

    const mig1 = await migrateHostelScope();
    expect(mig1.studentsMapped).toBe(1);
    expect(mig1.wardensMapped).toBe(1);
    expect(mig1.assignmentsCreated).toBe(1);

    const updatedStud = await User.findById(legacyStud.user._id);
    expect(String(updatedStud.blockId)).toBe(String(boysBlock._id));
    expect(updatedStud.hostelBlock).toBe('B-Hostel'); // legacy field preserved

    const wardenAssigns = await WardenAssignment.find({ wardenId: legacyWarden.user._id });
    expect(wardenAssigns).toHaveLength(1);
    expect(wardenAssigns[0].blockIds.map(String)).toEqual([String(boysBlock._id)]);

    // Second migration run is idempotent
    const mig2 = await migrateHostelScope();
    expect(mig2.studentsMapped).toBe(0);
    expect(mig2.assignmentsCreated).toBe(0);
    expect(mig2.assignmentsUpdated).toBe(0);
  });
});
