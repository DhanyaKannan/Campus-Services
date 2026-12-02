const request = require('supertest');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { env } = require('../src/config/env');
const { User } = require('../src/models/User');
const { HostelBlock } = require('../src/models/HostelBlock');
const { HostelAllocation } = require('../src/models/HostelAllocation');
const { WardenAssignment } = require('../src/models/WardenAssignment');
const { OutPass } = require('../src/models/OutPass');
const { AttendanceSession } = require('../src/models/AttendanceSession');
const { AttendanceRecord } = require('../src/models/AttendanceRecord');
const { FeeImportBatch } = require('../src/models/FeeImportBatch');
const { StudentFeeRecord } = require('../src/models/StudentFeeRecord');
const { Notification } = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const { signAccessToken } = require('../src/utils/tokens');
const { generateTotpSecret } = require('../src/utils/totp');
const attendanceService = require('../src/services/attendanceService');
const { runAttendanceCloseJob } = require('../src/services/attendanceCron');

const STRONG_PASSWORD = 'Password@123!';
let cachedHash = null;

async function createUser({
  name = 'User',
  email,
  role = 'student',
  phone = '+91-9876543210',
  rollNumber = '',
  allocationStatus = 'legacy',
} = {}) {
  if (!cachedHash) {
    cachedHash = await bcrypt.hash(STRONG_PASSWORD, 12);
  }
  const user = await User.create({
    name,
    email,
    passwordHash: cachedHash,
    role,
    phone,
    rollNumber,
    allocationStatus,
    isActive: true,
    emailVerified: true,
  });
  return { user, token: signAccessToken(user) };
}

async function setupAllocatedStudent({
  adminToken,
  block,
  level,
  hostelType,
  roomType = 'standard',
  rollNumber,
  email,
  name,
}) {
  const stud = await createUser({
    name,
    email,
    role: 'student',
    rollNumber,
    allocationStatus: 'pending',
  });
  const alloc = await HostelAllocation.create({
    rollNumber,
    name,
    level,
    roomType,
    hostelType,
    blockId: block._id,
    roomNumber: '301',
    academicYear: env.CURRENT_ACADEMIC_YEAR,
    active: true,
  });
  const linkRes = await request(app)
    .post(`/api/hostel/allocations/${alloc._id}/link`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ userId: stud.user._id });
  expect(linkRes.status).toBe(200);
  return { ...stud, allocation: alloc };
}

describe('Sub-Phase H4 — Hostel Attendance (Location + Rotating Code) and Fee Status', () => {
  test('Attendance rotating code, wrong-code lockout, geofence accept/reject, accuracy check, no raw coords stored, auto on_outpass, lazy absent & audit override', async () => {
    const admin = await createUser({ name: 'H4 Admin', email: 'h4admin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({
      name: 'H4-Boys-1',
      hostelType: 'boys',
      active: true,
      geofence: { lat: 13.0102, lng: 80.2355, radiusMeters: 150 },
    });
    const girlsBlock = await HostelBlock.create({
      name: 'H4-Girls-1',
      hostelType: 'girls',
      active: true,
      geofence: { lat: 13.0202, lng: 80.2455, radiusMeters: 150 },
    });

    const wardenBoysUg = await createUser({ name: 'H4 Warden Boys UG', email: 'h4wb@college.edu', role: 'warden' });
    const wardenGirlsUg = await createUser({ name: 'H4 Warden Girls UG', email: 'h4wg@college.edu', role: 'warden' });

    await WardenAssignment.create({
      wardenId: wardenBoysUg.user._id,
      blockIds: [boysBlock._id],
      levels: ['UG'],
      role: 'primary',
    });
    await WardenAssignment.create({
      wardenId: wardenGirlsUg.user._id,
      blockIds: [girlsBlock._id],
      levels: ['UG'],
      role: 'primary',
    });

    const b1 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'ATT-B1',
      email: 'attb1@college.edu',
      name: 'Att Boy 1',
    });
    const b2 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'ATT-B2',
      email: 'attb2@college.edu',
      name: 'Att Boy 2',
    });
    const b3Outpass = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'ATT-B3',
      email: 'attb3@college.edu',
      name: 'Att Boy 3',
    });
    const bPg = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'PG',
      hostelType: 'boys',
      rollNumber: 'ATT-BPG',
      email: 'attbpg@college.edu',
      name: 'Att Boy PG',
    });

    const now = new Date();
    const winStart = new Date(now.getTime() - 10 * 60 * 1000);
    const winEnd = new Date(now.getTime() + 20 * 60 * 1000);

    // Approved active OutPass for b3Outpass overlapping the attendance window
    await OutPass.create({
      studentId: b3Outpass.user._id,
      rollNumber: 'ATT-B3',
      hostelType: 'boys',
      blockId: boysBlock._id,
      hostelBlock: boysBlock.name,
      level: 'UG',
      roomNumber: '301',
      reasonCategory: 'home',
      status: 'active',
      createdBy: b3Outpass.user._id,
      totpSecret: generateTotpSecret(),
      segments: [
        {
          from: new Date(now.getTime() - 60 * 60 * 1000),
          to: new Date(now.getTime() + 2 * 60 * 60 * 1000),
          kind: 'original',
          status: 'approved',
        },
      ],
    });

    // Cross-scope warden cannot open session on boysBlock or for PG level
    const crossOpen = await request(app)
      .post('/api/attendance/sessions')
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`)
      .send({ blockId: boysBlock._id, windowStart: winStart, windowEnd: winEnd });
    expect(crossOpen.status).toBe(403);

    const pgOpen = await request(app)
      .post('/api/attendance/sessions')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ blockId: boysBlock._id, level: 'PG', windowStart: winStart, windowEnd: winEnd });
    expect(pgOpen.status).toBe(403);

    // Open Boys UG attendance session
    const openRes = await request(app)
      .post('/api/attendance/sessions')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ blockId: boysBlock._id, level: 'UG', windowStart: winStart, windowEnd: winEnd });
    expect(openRes.status).toBe(201);
    const sessionId = openRes.body.data.session._id;

    // Fetch live rotating 6-digit code
    const codeRes = await request(app)
      .get(`/api/attendance/sessions/${sessionId}/live-code`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(codeRes.status).toBe(200);
    const validCode = codeRes.body.data.liveCode.code;
    expect(validCode).toMatch(/^\d{6}$/);

    // Verify auto on_outpass recorded for b3Outpass
    const detailRes1 = await request(app)
      .get(`/api/attendance/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(detailRes1.status).toBe(200);
    expect(detailRes1.body.data.counts.on_outpass).toBe(1);
    expect(detailRes1.body.data.counts.notYetMarked).toBe(2);

    // Student PG cannot mark UG session
    const pgMark = await request(app)
      .post(`/api/attendance/sessions/${sessionId}/mark`)
      .set('Authorization', `Bearer ${bPg.token}`)
      .send({
        code: validCode,
        method: 'code',
        lat: 13.0102,
        lng: 80.2355,
        accuracyMeters: 15,
        geoConsent: true,
      });
    expect(pgMark.status).toBe(403);

    // Explicit geoConsent required
    const noConsent = await request(app)
      .post(`/api/attendance/sessions/${sessionId}/mark`)
      .set('Authorization', `Bearer ${b1.token}`)
      .send({
        code: validCode,
        lat: 13.0102,
        lng: 80.2355,
        accuracyMeters: 15,
        geoConsent: false,
      });
    expect(noConsent.status).toBe(400);

    // Accuracy rejection (> 100m default)
    const badAcc = await request(app)
      .post(`/api/attendance/sessions/${sessionId}/mark`)
      .set('Authorization', `Bearer ${b1.token}`)
      .send({
        code: validCode,
        lat: 13.0102,
        lng: 80.2355,
        accuracyMeters: 250,
        geoConsent: true,
      });
    expect(badAcc.status).toBe(400);

    // Outside geofence rejection (> 150m away)
    const farAway = await request(app)
      .post(`/api/attendance/sessions/${sessionId}/mark`)
      .set('Authorization', `Bearer ${b1.token}`)
      .send({
        code: validCode,
        lat: 13.025, // ~1.6 km away
        lng: 80.2355,
        accuracyMeters: 10,
        geoConsent: true,
      });
    expect(farAway.status).toBe(403);

    // Inside geofence + valid code + configured CAMPUS_IP_RANGES -> accepts & stores NO raw coords
    const origRanges = env.CAMPUS_IP_RANGES;
    try {
      env.CAMPUS_IP_RANGES = ['10.20.0.0/16'];
      const okMark = await request(app)
        .post(`/api/attendance/sessions/${sessionId}/mark`)
        .set('Authorization', `Bearer ${b1.token}`)
        .set('X-Forwarded-For', '10.20.5.42')
        .send({
          code: validCode,
          method: 'qr',
          lat: 13.0105, // ~33m north
          lng: 80.2355,
          accuracyMeters: 12,
          geoConsent: true,
        });
      expect(okMark.status).toBe(201);
      expect(okMark.body.data.record.status).toBe('present');
      expect(okMark.body.data.record.locationProof.insideGeofence).toBe(true);
      expect(okMark.body.data.record.locationProof.onCampusNetwork).toBe('true');

      // Raw lat/lng coordinates must NEVER appear in saved AttendanceRecord document
      const rawDoc = await AttendanceRecord.findById(okMark.body.data.record._id).lean();
      expect(rawDoc.locationProof.lat).toBeUndefined();
      expect(rawDoc.locationProof.lng).toBeUndefined();
      const docString = JSON.stringify(rawDoc);
      expect(docString).not.toContain('13.0105');
      expect(docString).not.toContain('80.2355');
    } finally {
      env.CAMPUS_IP_RANGES = origRanges;
    }

    // Wrong code lockout after 5 attempts on b2
    const wrongCode = validCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      const r = await request(app)
        .post(`/api/attendance/sessions/${sessionId}/mark`)
        .set('Authorization', `Bearer ${b2.token}`)
        .send({ code: wrongCode, lat: 13.0102, lng: 80.2355, accuracyMeters: 10, geoConsent: true });
      expect(r.status).toBe(400);
    }
    const fifth = await request(app)
      .post(`/api/attendance/sessions/${sessionId}/mark`)
      .set('Authorization', `Bearer ${b2.token}`)
      .send({ code: wrongCode, lat: 13.0102, lng: 80.2355, accuracyMeters: 10, geoConsent: true });
    expect(fifth.status).toBe(423);

    // Even with valid code, locked student gets 423
    const lockedAttempt = await request(app)
      .post(`/api/attendance/sessions/${sessionId}/mark`)
      .set('Authorization', `Bearer ${b2.token}`)
      .send({ code: validCode, lat: 13.0102, lng: 80.2355, accuracyMeters: 10, geoConsent: true });
    expect(lockedAttempt.status).toBe(423);

    // Override without reason rejected (400); with reason succeeds & audit logged
    const noReasonOverride = await request(app)
      .patch(`/api/attendance/sessions/${sessionId}/override`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ studentId: b2.user._id, status: 'on_leave', reason: '' });
    expect(noReasonOverride.status).toBe(400);

    // Lazy absent computation once window closes (without cron): set windowEnd in the past and read session detail
    const expiredSess = await AttendanceSession.create({
      hostelType: 'boys',
      blockId: boysBlock._id,
      level: 'UG',
      coveredLevels: ['UG'],
      date: '2026-12-01',
      windowStart: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      windowEnd: new Date(now.getTime() - 10 * 60 * 1000),
      createdBy: wardenBoysUg.user._id,
      codeSecret: generateTotpSecret(),
      status: 'open',
    });

    // Expired window rejects marking
    const expMark = await request(app)
      .post(`/api/attendance/sessions/${expiredSess._id}/mark`)
      .set('Authorization', `Bearer ${b1.token}`)
      .send({ code: '123456', lat: 13.0102, lng: 80.2355, accuracyMeters: 10, geoConsent: true });
    expect(expMark.status).toBe(400);

    // Reading session lazily closes it & marks b1 and b2 absent (b3Outpass is on_outpass)
    const expDetail = await request(app)
      .get(`/api/attendance/sessions/${expiredSess._id}`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(expDetail.status).toBe(200);
    expect(expDetail.body.data.session.status).toBe('closed');
    expect(expDetail.body.data.counts.absent).toBe(2);
    expect(expDetail.body.data.counts.on_outpass).toBe(1);

    // Override b2 from absent to on_leave with reason & audit check
    const okOverride = await request(app)
      .patch(`/api/attendance/sessions/${expiredSess._id}/override`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ studentId: b2.user._id, status: 'on_leave', reason: 'Medical leave approved by dean' });
    expect(okOverride.status).toBe(200);
    expect(okOverride.body.data.record.status).toBe('on_leave');

    const overrideAudit = await AuditLog.findOne({
      action: 'ATTENDANCE_OVERRIDDEN',
      targetId: okOverride.body.data.record._id,
    });
    expect(overrideAudit).not.toBeNull();

    // Idempotent cron close job test on another expired open session
    const cronSess = await AttendanceSession.create({
      hostelType: 'boys',
      blockId: boysBlock._id,
      level: 'UG',
      coveredLevels: ['UG'],
      date: '2026-12-01',
      windowStart: new Date(now.getTime() - 3 * 60 * 60 * 1000),
      windowEnd: new Date(now.getTime() - 30 * 60 * 1000),
      createdBy: wardenBoysUg.user._id,
      codeSecret: generateTotpSecret(),
      status: 'open',
    });
    const closedCount1 = await runAttendanceCloseJob();
    const closedCount2 = await runAttendanceCloseJob();
    expect(closedCount1).toBe(1);
    expect(closedCount2).toBe(0);

    // Scoped CSV export blocks cross-scope warden and exports only scoped rows
    const crossCsv = await request(app)
      .get(`/api/attendance/export?blockId=${boysBlock._id}`)
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`);
    expect(crossCsv.status).toBe(403);

    const okCsv = await request(app)
      .get('/api/attendance/export')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(okCsv.status).toBe(200);
    expect(okCsv.text).toContain('ATT-B1');
    expect(okCsv.text).not.toContain('ATT-BPG');

    // Student history & percentage
    const myAtt = await request(app)
      .get('/api/attendance/my')
      .set('Authorization', `Bearer ${b1.token}`);
    expect(myAtt.status).toBe(200);
    expect(myAtt.body.data.summary.present).toBe(1);
    expect(myAtt.body.data.summary.absent).toBe(2);
    expect(cronSess._id).toBeDefined();
  });

  test('FeeStructure, CSV payment import validation & idempotency, office/security role isolation, scoped dues & 7-day reminder limit, and warden dashboard counts', async () => {
    const admin = await createUser({ name: 'Fee Admin', email: 'h4feeadmin@college.edu', role: 'admin' });
    const officeUser = await createUser({ name: 'Accounts Cell', email: 'h4office@college.edu', role: 'office' });
    const securityUser = await createUser({ name: 'Gate Security', email: 'h4sec@college.edu', role: 'security' });

    const boysBlock = await HostelBlock.create({ name: 'Fee-Boys-1', hostelType: 'boys', active: true });
    const girlsBlock = await HostelBlock.create({ name: 'Fee-Girls-1', hostelType: 'girls', active: true });

    const wardenBoysUg = await createUser({ name: 'Fee Warden Boys', email: 'fwboys@college.edu', role: 'warden' });
    const wardenGirlsUg = await createUser({ name: 'Fee Warden Girls', email: 'fwgirls@college.edu', role: 'warden' });

    await WardenAssignment.create({ wardenId: wardenBoysUg.user._id, blockIds: [boysBlock._id], levels: ['UG'], role: 'primary' });
    await WardenAssignment.create({ wardenId: wardenGirlsUg.user._id, blockIds: [girlsBlock._id], levels: ['UG'], role: 'primary' });

    const b1 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      roomType: 'standard',
      hostelType: 'boys',
      rollNumber: 'FEE-B1',
      email: 'feeb1@college.edu',
      name: 'Fee Boy 1',
    });
    const b2 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      roomType: 'standard',
      hostelType: 'boys',
      rollNumber: 'FEE-B2',
      email: 'feeb2@college.edu',
      name: 'Fee Boy 2',
    });
    const g1 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: girlsBlock,
      level: 'UG',
      roomType: 'standard',
      hostelType: 'girls',
      rollNumber: 'FEE-G1',
      email: 'feeg1@college.edu',
      name: 'Fee Girl 1',
    });

    // Office cannot see OTHER modules; Security cannot access Fees or Attendance
    const officeForbiddenEndpoints = [
      '/api/complaints/queue',
      '/api/outpasses/register',
      '/api/notices',
      '/api/mess',
      '/api/food-posts',
      '/api/management-contacts',
      '/api/maintenance-workers',
      '/api/event-vendors',
      '/api/freelancers',
      '/api/attendance/sessions',
      '/api/hostel/warden/dashboard',
      '/api/admin/users',
    ];
    for (const ep of officeForbiddenEndpoints) {
      const res = await request(app).get(ep).set('Authorization', `Bearer ${officeUser.token}`);
      expect(res.status).toBe(403);
    }

    const secFeeRes = await request(app).get('/api/fees/records').set('Authorization', `Bearer ${securityUser.token}`);
    expect(secFeeRes.status).toBe(403);
    const secMyFeeRes = await request(app).get('/api/fees/my').set('Authorization', `Bearer ${securityUser.token}`);
    expect(secMyFeeRes.status).toBe(403);
    const secAttRes = await request(app).get('/api/attendance/my').set('Authorization', `Bearer ${securityUser.token}`);
    expect(secAttRes.status).toBe(403);

    // Admin creates FeeStructure for UG standard
    const stRes = await request(app)
      .post('/api/fees/structures')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        academicYear: env.CURRENT_ACADEMIC_YEAR,
        level: 'UG',
        roomType: 'standard',
        hostelFee: 45000,
        breakageDeposit: 5000,
        notes: 'Standard UG annual fee',
      });
    expect(stRes.status).toBe(201);

    // Dry-run CSV preview with valid row, duplicate row, and invalid/missing-allocation rows
    const csvText = [
      'rollNumber,academicYear,itemType,amountPaid,paidOn,receiptNo',
      `FEE-B1,${env.CURRENT_ACADEMIC_YEAR},hostel_fee,45000,2026-08-01,RCP-1001`,
      `FEE-B1,${env.CURRENT_ACADEMIC_YEAR},hostel_fee,45000,2026-08-01,RCP-1001`,
      `FEE-B1,${env.CURRENT_ACADEMIC_YEAR},breakage_deposit,5000,2026-08-01,RCP-1002`,
      `FEE-B2,${env.CURRENT_ACADEMIC_YEAR},hostel_fee,20000,2026-08-02,RCP-1003`,
      `UNKNOWN-99,${env.CURRENT_ACADEMIC_YEAR},hostel_fee,45000,2026-08-02,RCP-9999`,
      `FEE-B2,${env.CURRENT_ACADEMIC_YEAR},invalid_type,-50,bad-date,`,
    ].join('\n');

    const prevRes = await request(app)
      .post('/api/fees/imports/preview')
      .set('Authorization', `Bearer ${officeUser.token}`)
      .send({ csvText, fileName: 'aug-receipts.csv' });
    expect(prevRes.status).toBe(200);
    expect(prevRes.body.data.preview.validCount).toBe(3);
    expect(prevRes.body.data.preview.duplicateCount).toBe(1);
    expect(prevRes.body.data.preview.errorCount).toBe(2);

    // Confirm import + re-import same CSV idempotently
    const conf1 = await request(app)
      .post('/api/fees/imports/confirm')
      .set('Authorization', `Bearer ${officeUser.token}`)
      .send({ csvText, fileName: 'aug-receipts.csv' });
    expect(conf1.status).toBe(201);
    expect(conf1.body.data.batch.recordedCount).toBe(3);

    const conf2 = await request(app)
      .post('/api/fees/imports/confirm')
      .set('Authorization', `Bearer ${officeUser.token}`)
      .send({ csvText, fileName: 'aug-receipts.csv' });
    expect(conf2.status).toBe(201);
    expect(conf2.body.data.batch.recordedCount).toBe(0);
    expect(conf2.body.data.batch.skippedDuplicateCount).toBe(4);

    // Verify FeeImportBatch & StudentFeeRecord saved without duplication
    const b1FeeDoc = await StudentFeeRecord.findOne({ rollNumber: 'FEE-B1', academicYear: env.CURRENT_ACADEMIC_YEAR });
    expect(b1FeeDoc.items.length).toBe(2);
    const batches = await FeeImportBatch.find({});
    expect(batches.length).toBe(2);

    // Warden Boys UG sees FEE-B1 (paid/paid) & FEE-B2 (partial hostelFee, unpaid breakage), NOT FEE-G1
    const wardenFeesRes = await request(app)
      .get('/api/fees/warden/list')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(wardenFeesRes.status).toBe(200);
    const rows = wardenFeesRes.body.data.records;
    expect(rows.map((r) => r.rollNumber)).toEqual(['FEE-B1', 'FEE-B2']);
    const b2Row = rows.find((r) => r.rollNumber === 'FEE-B2');
    expect(b2Row.hostelFee.status).toBe('partial');
    expect(b2Row.breakageDeposit.status).toBe('unpaid');

    // Scoped unpaid CSV export contains only FEE-B2, never FEE-G1
    const unpaidCsv = await request(app)
      .get('/api/fees/warden/export')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(unpaidCsv.status).toBe(200);
    expect(unpaidCsv.text).toContain('FEE-B2');
    expect(unpaidCsv.text).not.toContain('FEE-B1');
    expect(unpaidCsv.text).not.toContain('FEE-G1');

    // Warden cannot remind girls student g1
    const crossRemind = await request(app)
      .post('/api/fees/warden/remind')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ studentIds: [g1.user._id] });
    expect(crossRemind.status).toBe(403);

    // Send reminder to FEE-B2 once succeeds; immediate repeat within 7 days fails with 429
    const rem1 = await request(app)
      .post('/api/fees/warden/remind')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ studentIds: [b2.user._id], message: 'Please settle before Friday.' });
    expect(rem1.status).toBe(200);
    expect(rem1.body.data.sentCount).toBe(1);

    const rem2 = await request(app)
      .post('/api/fees/warden/remind')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ studentIds: [b2.user._id] });
    expect(rem2.status).toBe(429);

    const feeNotifs = await Notification.find({ userId: b2.user._id, refType: 'fee_reminder' });
    expect(feeNotifs.length).toBe(1);

    // Student sees only own fee status & payment portal link from env
    const origPortal = env.PAYMENT_PORTAL_URL;
    try {
      env.PAYMENT_PORTAL_URL = 'https://pay.college.edu/hostel';
      const studFeeRes = await request(app)
        .get('/api/fees/my')
        .set('Authorization', `Bearer ${b2.token}`);
      expect(studFeeRes.status).toBe(200);
      expect(studFeeRes.body.data.rollNumber).toBe('FEE-B2');
      expect(studFeeRes.body.data.hostelFee.status).toBe('partial');
      expect(studFeeRes.body.data.hostelFee.balance).toBe(25000);
      expect(studFeeRes.body.data.paymentPortalUrl).toBe('https://pay.college.edu/hostel');
    } finally {
      env.PAYMENT_PORTAL_URL = origPortal;
    }

    // Warden dashboard returns attendanceSummary + real unpaidBreakageCount (1 for FEE-B2)
    const dashRes = await request(app)
      .get('/api/hostel/warden/dashboard')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.today.attendanceSummary).toBeDefined();
    expect(dashRes.body.data.today.unpaidBreakageCount).toBe(1);
    expect(b1._id).toBeUndefined();
  });
});
