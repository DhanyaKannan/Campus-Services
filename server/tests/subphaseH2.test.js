const request = require('supertest');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');

const app = require('../src/app');
const { env } = require('../src/config/env');
const { User } = require('../src/models/User');
const { HostelBlock } = require('../src/models/HostelBlock');
const { HostelAllocation } = require('../src/models/HostelAllocation');
const { WardenAssignment } = require('../src/models/WardenAssignment');
const { OutPass } = require('../src/models/OutPass');
const { Notification } = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const { signAccessToken } = require('../src/utils/tokens');
const { computeTotpForStep, getTimeStep } = require('../src/utils/totp');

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

/**
 * Builds a UTC Date for a given IST offset date (today or +N days) at specific IST HH:MM.
 */
function istDateAt(daysOffset, hour, minute) {
  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  istNow.setUTCDate(istNow.getUTCDate() + daysOffset);
  istNow.setUTCHours(hour, minute, 0, 0);
  return new Date(istNow.getTime() - 5.5 * 60 * 60 * 1000);
}

async function setupAllocatedStudent({ adminToken, block, level, hostelType, rollNumber, email, name }) {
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
    hostelType,
    blockId: block._id,
    roomNumber: '101',
    academicYear: env.CURRENT_ACADEMIC_YEAR,
    active: true,
  });
  await request(app)
    .post(`/api/hostel/allocations/${alloc._id}/link`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ userId: stud.user._id });
  return stud;
}

describe('Sub-Phase H2 — Online Out Pass, Extensions, TOTP & Security Gate', () => {
  test('Scope isolation, curfew, maxHours, weekly limit, lazy approval escalation, and scoped CSV export', async () => {
    const admin = await createUser({ name: 'Admin', email: 'h2admin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'Boys-OP1', hostelType: 'boys', active: true });
    const girlsBlock = await HostelBlock.create({ name: 'Girls-OP1', hostelType: 'girls', active: true });

    const wardenBoysUg = await createUser({ name: 'Warden Boys UG', email: 'wbug@college.edu', role: 'warden' });
    const backupBoysUg = await createUser({ name: 'Backup Boys UG', email: 'wbug.bk@college.edu', role: 'warden' });
    const wardenBoysPg = await createUser({ name: 'Warden Boys PG', email: 'wbpg@college.edu', role: 'warden' });
    const wardenGirlsUg = await createUser({ name: 'Warden Girls UG', email: 'wgug@college.edu', role: 'warden' });

    await WardenAssignment.create({ wardenId: wardenBoysUg.user._id, blockIds: [boysBlock._id], levels: ['UG'], role: 'primary' });
    await WardenAssignment.create({ wardenId: backupBoysUg.user._id, blockIds: [boysBlock._id], levels: ['UG'], role: 'backup' });
    await WardenAssignment.create({ wardenId: wardenBoysPg.user._id, blockIds: [boysBlock._id], levels: ['PG'], role: 'primary' });
    await WardenAssignment.create({ wardenId: wardenGirlsUg.user._id, blockIds: [girlsBlock._id], levels: ['UG'], role: 'primary' });

    const studUg = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'OPUG01',
      email: 'opug@college.edu',
      name: 'Kiran UG',
    });
    const studGirlsUg = await setupAllocatedStudent({
      adminToken: admin.token,
      block: girlsBlock,
      level: 'UG',
      hostelType: 'girls',
      rollNumber: 'OPGG01',
      email: 'opgg@college.edu',
      name: 'Divya Girls',
    });

    // Girls default curfew is stricter (07:00 - 19:30); 20:00 IST fails curfew
    const pastGirlsCurfew = await request(app)
      .post('/api/outpasses')
      .set('Authorization', `Bearer ${studGirlsUg.token}`)
      .send({
        from: istDateAt(1, 10, 0).toISOString(),
        to: istDateAt(1, 20, 0).toISOString(),
        reasonCategory: 'Personal Errand',
      });
    expect(pastGirlsCurfew.status).toBe(400);

    // Exceeds boys maxHoursPerPass (12h): 07:00 to 20:30 = 13.5h -> 400
    const tooLongRes = await request(app)
      .post('/api/outpasses')
      .set('Authorization', `Bearer ${studUg.token}`)
      .send({
        from: istDateAt(1, 7, 0).toISOString(),
        to: istDateAt(1, 20, 30).toISOString(),
        reasonCategory: 'Home Visit',
      });
    expect(tooLongRes.status).toBe(400);

    // Valid Boys UG request
    const req1 = await request(app)
      .post('/api/outpasses')
      .set('Authorization', `Bearer ${studUg.token}`)
      .send({
        from: istDateAt(1, 10, 0).toISOString(),
        to: istDateAt(1, 14, 0).toISOString(),
        reasonCategory: 'Medical',
        reasonNote: 'Dental checkup',
      });
    expect(req1.status).toBe(201);
    const passId = req1.body.data.outPass._id;
    expect(req1.body.data.outPass.approvalEscalationLevel).toBe(0);

    // Second open pass blocked (one open pass at a time)
    const secondOpen = await request(app)
      .post('/api/outpasses')
      .set('Authorization', `Bearer ${studUg.token}`)
      .send({
        from: istDateAt(2, 10, 0).toISOString(),
        to: istDateAt(2, 12, 0).toISOString(),
        reasonCategory: 'Medical',
      });
    expect(secondOpen.status).toBe(409);

    // Cross-scope wardens (Boys PG and Girls UG) CANNOT decide -> 403
    const pgDecide = await request(app)
      .patch(`/api/outpasses/${passId}/decide`)
      .set('Authorization', `Bearer ${wardenBoysPg.token}`)
      .send({ decision: 'approve' });
    expect(pgDecide.status).toBe(403);

    const girlsDecide = await request(app)
      .patch(`/api/outpasses/${passId}/decide`)
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`)
      .send({ decision: 'approve' });
    expect(girlsDecide.status).toBe(403);

    // Backup warden CANNOT decide before 10-min escalation window
    const earlyBackupDecide = await request(app)
      .patch(`/api/outpasses/${passId}/decide`)
      .set('Authorization', `Bearer ${backupBoysUg.token}`)
      .send({ decision: 'approve' });
    expect(earlyBackupDecide.status).toBe(403);

    // Backdate createdAt by 15 minutes -> lazy escalation to backup (level 1), then 35m -> admin (level 2)
    await OutPass.collection.updateOne(
      { _id: (await OutPass.findById(passId))._id },
      { $set: { createdAt: new Date(Date.now() - 15 * 60 * 1000) } }
    );
    const lazyLvl1 = await request(app)
      .get(`/api/outpasses/${passId}`)
      .set('Authorization', `Bearer ${studUg.token}`);
    expect(lazyLvl1.body.data.outPass.approvalEscalationLevel).toBe(1);
    expect(String(lazyLvl1.body.data.outPass.currentApproverId._id)).toBe(String(backupBoysUg.user._id));

    // Backup warden CAN now approve after escalation window
    const backupApprove = await request(app)
      .patch(`/api/outpasses/${passId}/decide`)
      .set('Authorization', `Bearer ${backupBoysUg.token}`)
      .send({ decision: 'approve' });
    expect(backupApprove.status).toBe(200);
    expect(backupApprove.body.data.outPass.status).toBe('approved');

    // Weekly limit check: set girls maxPassesPerWeek = 1 via admin settings, approve/return 1, second fails
    await request(app)
      .put('/api/hostel/settings/girls')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        outPass: {
          allowedStart: '07:00',
          allowedEnd: '19:30',
          maxHoursPerPass: 8,
          maxPassesPerWeek: 1,
          reasonCategories: ['Medical', 'Personal Errand'],
          maxExtensions: 2,
          extensionWindowMinutes: 30,
          approvalEscalationMinutes: { backupAfter: 10, adminAfter: 30 },
        },
      });

    const girlsPass1 = await request(app)
      .post('/api/outpasses')
      .set('Authorization', `Bearer ${studGirlsUg.token}`)
      .send({
        from: istDateAt(1, 9, 0).toISOString(),
        to: istDateAt(1, 11, 0).toISOString(),
        reasonCategory: 'Medical',
      });
    expect(girlsPass1.status).toBe(201);
    await request(app)
      .patch(`/api/outpasses/${girlsPass1.body.data.outPass._id}/decide`)
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`)
      .send({ decision: 'approve' });

    // Cancel or return first pass, then weekly limit of 1 still blocks second pass this week
    await OutPass.updateOne({ _id: girlsPass1.body.data.outPass._id }, { $set: { status: 'returned' } });
    const girlsPass2 = await request(app)
      .post('/api/outpasses')
      .set('Authorization', `Bearer ${studGirlsUg.token}`)
      .send({
        from: istDateAt(2, 9, 0).toISOString(),
        to: istDateAt(2, 11, 0).toISOString(),
        reasonCategory: 'Medical',
      });
    expect(girlsPass2.status).toBe(400);

    // CSV Export is strictly scoped to warden (Girls warden sees only OPGG01, not OPUG01)
    const girlsCsvRes = await request(app)
      .get('/api/outpasses/register/export')
      .set('Authorization', `Bearer ${wardenGirlsUg.token}`);
    expect(girlsCsvRes.status).toBe(200);
    expect(girlsCsvRes.text).toContain('OPGG01');
    expect(girlsCsvRes.text).not.toContain('OPUG01');
  });

  test('Extensions contiguity & limits, TOTP acceptance window & rejection of old codes, double OUT scan, IN before OUT, overdue & late_return', async () => {
    const admin = await createUser({ name: 'Admin', email: 'gateadmin@college.edu', role: 'admin' });
    const block = await HostelBlock.create({ name: 'Boys-Gate', hostelType: 'boys', active: true });
    const warden = await createUser({ name: 'Gate Warden', email: 'gw@college.edu', role: 'warden' });
    const secTarget = await createUser({ name: 'Watchman', email: 'watchman@college.edu', role: 'student' });

    // Admin promotes Watchman to 'security' (audit logged)
    const promoteRes = await request(app)
      .patch(`/api/admin/users/${secTarget.user._id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'security' });
    expect(promoteRes.status).toBe(200);
    const securityToken = signAccessToken(await User.findById(secTarget.user._id));

    await WardenAssignment.create({ wardenId: warden.user._id, blockIds: [block._id], levels: ['UG'], role: 'primary' });
    const stud = await setupAllocatedStudent({
      adminToken: admin.token,
      block,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'GATE01',
      email: 'gate01@college.edu',
      name: 'Vignesh',
    });

    // Security cannot see phone numbers or directories, and cannot approve passes
    const secContacts = await request(app)
      .get('/api/management-contacts')
      .set('Authorization', `Bearer ${securityToken}`);
    expect(secContacts.status).toBe(403);

    // Create a pass starting 10 min ago and ending 20 min from now (ensure within IST curfew via settings)
    await request(app)
      .put('/api/hostel/settings/boys')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        outPass: {
          allowedStart: '00:00',
          allowedEnd: '23:59',
          maxHoursPerPass: 24,
          maxPassesPerWeek: 10,
          reasonCategories: ['Other'],
          maxExtensions: 1,
          extensionWindowMinutes: 30,
          approvalEscalationMinutes: { backupAfter: 10, adminAfter: 30 },
        },
      });

    const nowMs = Date.now();
    const startAt = new Date(nowMs - 10 * 60 * 1000);
    const endAt = new Date(nowMs + 20 * 60 * 1000);

    // Warden directly generates an approved pass
    const genRes = await request(app)
      .post('/api/outpasses/generate')
      .set('Authorization', `Bearer ${warden.token}`)
      .send({
        rollNumber: 'GATE01',
        from: startAt.toISOString(),
        to: endAt.toISOString(),
        reasonCategory: 'Other',
        reasonNote: 'Direct emergency pass',
      });
    expect(genRes.status).toBe(201);
    const passId = genRes.body.data.outPass._id;

    // Fetch active pass as student -> gets rotating 6-digit TOTP code (secret itself hidden)
    const activeRes = await request(app)
      .get('/api/outpasses/my/active')
      .set('Authorization', `Bearer ${stud.token}`);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.data.activePass.totpSecret).toBeUndefined();
    const currentCode = activeRes.body.data.activePass.totp.code;
    expect(currentCode).toMatch(/^\d{6}$/);

    // Security cannot approve anything
    const secApprove = await request(app)
      .patch(`/api/outpasses/${passId}/decide`)
      .set('Authorization', `Bearer ${securityToken}`)
      .send({ decision: 'approve' });
    expect(secApprove.status).toBe(403);

    // TOTP acceptance window: previous (-1) & next (+1) 30s steps work; -2 step (60s old) is rejected
    const rawPassDoc = await OutPass.findById(passId).select('+totpSecret');
    const stepNow = getTimeStep(Date.now());
    const prevStepCode = computeTotpForStep(rawPassDoc.totpSecret, stepNow - 1);
    const nextStepCode = computeTotpForStep(rawPassDoc.totpSecret, stepNow + 1);
    const oldStepCode = computeTotpForStep(rawPassDoc.totpSecret, stepNow - 2);

    const prevVerify = await request(app)
      .post('/api/gate/verify')
      .set('Authorization', `Bearer ${securityToken}`)
      .send({ rollNumber: 'GATE01', code: prevStepCode });
    expect(prevVerify.status).toBe(200);
    expect(prevVerify.body.data.verification.valid).toBe(true);
    expect(prevVerify.body.data.verification.pass.student.phone).toBeUndefined();
    expect(prevVerify.body.data.verification.pass.student.email).toBeUndefined();

    const nextVerify = await request(app)
      .post('/api/gate/verify')
      .set('Authorization', `Bearer ${securityToken}`)
      .send({ passId, code: nextStepCode });
    expect(nextVerify.status).toBe(200);
    expect(nextVerify.body.data.verification.valid).toBe(true);

    const oldVerify = await request(app)
      .post('/api/gate/verify')
      .set('Authorization', `Bearer ${securityToken}`)
      .send({ passId, code: oldStepCode });
    expect(oldVerify.status).toBe(200);
    expect(oldVerify.body.data.verification.valid).toBe(false);
    expect(oldVerify.body.data.verification.verdict).toBe('NOT_VALID');

    // IN before OUT is rejected
    const earlyIn = await request(app)
      .post('/api/gate/in')
      .set('Authorization', `Bearer ${securityToken}`)
      .send({ passId, code: currentCode });
    expect(earlyIn.status).toBe(400);

    // Concurrent double OUT scan creates ONLY ONE movement (one 200, one 409)
    const [out1, out2] = await Promise.all([
      request(app)
        .post('/api/gate/out')
        .set('Authorization', `Bearer ${securityToken}`)
        .send({ passId, code: currentCode, method: 'qr' }),
      request(app)
        .post('/api/gate/out')
        .set('Authorization', `Bearer ${securityToken}`)
        .send({ passId, code: currentCode, method: 'qr' }),
    ]);
    const outStatuses = [out1.status, out2.status].sort();
    expect(outStatuses).toEqual([200, 409]);

    const afterOutDoc = await OutPass.findById(passId);
    expect(afterOutDoc.movements).toHaveLength(1);
    expect(afterOutDoc.movements[0].type).toBe('OUT');

    // Extension contiguity: non-contiguous "from" is rejected; contiguous extension succeeds and respects maxExtensions=1
    const badExt = await request(app)
      .post(`/api/outpasses/${passId}/extend`)
      .set('Authorization', `Bearer ${stud.token}`)
      .send({
        from: new Date(endAt.getTime() + 5 * 60 * 1000).toISOString(),
        to: new Date(endAt.getTime() + 25 * 60 * 1000).toISOString(),
      });
    expect(badExt.status).toBe(400);

    const extEnd = new Date(endAt.getTime() + 25 * 60 * 1000);
    const goodExt = await request(app)
      .post(`/api/outpasses/${passId}/extend`)
      .set('Authorization', `Bearer ${stud.token}`)
      .send({
        to: extEnd.toISOString(),
        note: 'Bus delayed',
      });
    expect(goodExt.status).toBe(200);
    expect(goodExt.body.data.outPass.hasPendingExtension).toBe(true);

    // Warden approves extension -> effectiveEnd updates, maxExtensions (1) blocks another extension
    const extDecide = await request(app)
      .patch(`/api/outpasses/${passId}/decide`)
      .set('Authorization', `Bearer ${warden.token}`)
      .send({ decision: 'approve' });
    expect(extDecide.status).toBe(200);
    expect(new Date(extDecide.body.data.outPass.effectiveEnd).getTime()).toBe(extEnd.getTime());

    const secondExt = await request(app)
      .post(`/api/outpasses/${passId}/extend`)
      .set('Authorization', `Bearer ${stud.token}`)
      .send({
        to: new Date(extEnd.getTime() + 10 * 60 * 1000).toISOString(),
      });
    expect(secondExt.status).toBe(400);

    // Overdue computed lazily without cron when effectiveEnd passes before IN
    await OutPass.collection.updateOne(
      { _id: afterOutDoc._id },
      {
        $set: {
          'segments.0.to': new Date(Date.now() - 20 * 60 * 1000),
          'segments.1.to': new Date(Date.now() - 12 * 60 * 1000),
        },
      }
    );

    const overdueGateRes = await request(app)
      .get('/api/gate/overdue')
      .set('Authorization', `Bearer ${securityToken}`);
    expect(overdueGateRes.status).toBe(200);
    expect(overdueGateRes.body.data.passes).toHaveLength(1);
    expect(overdueGateRes.body.data.passes[0].isOverdue).toBe(true);
    expect(overdueGateRes.body.data.passes[0].overdueMinutes).toBeGreaterThanOrEqual(11);

    // Entry after expiry records IN as late_return with lateByMinutes and notifies warden
    const lateInRes = await request(app)
      .post('/api/gate/in')
      .set('Authorization', `Bearer ${securityToken}`)
      .send({ passId, code: computeTotpForStep(rawPassDoc.totpSecret, getTimeStep(Date.now())) });
    expect(lateInRes.status).toBe(200);
    expect(lateInRes.body.data.pass.status).toBe('late_return');
    const inMov = lateInRes.body.data.pass.movements.find((m) => m.type === 'IN');
    expect(inMov.lateByMinutes).toBeGreaterThanOrEqual(11);

    const wardenLateNotif = await Notification.findOne({
      userId: warden.user._id,
      refType: 'outpass',
      refId: passId,
    });
    expect(wardenLateNotif).toBeTruthy();

    // Audit logs recorded for direct generation, extension approval, OUT, and late IN
    const outAudit = await AuditLog.findOne({ action: 'OUTPASS_OUT_RECORDED', targetId: passId });
    const inAudit = await AuditLog.findOne({ action: 'OUTPASS_LATE_RETURN_RECORDED', targetId: passId });
    expect(outAudit).toBeTruthy();
    expect(inAudit).toBeTruthy();
  });

  test('Gate identification photo privacy and brute-force code lockout per pass', async () => {
    const admin = await createUser({ name: 'Admin', email: 'photoadmin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'Boys-Pic', hostelType: 'boys', active: true });
    const girlsBlock = await HostelBlock.create({ name: 'Girls-Pic', hostelType: 'girls', active: true });

    const boysWarden = await createUser({ name: 'Boys Warden', email: 'bpw@college.edu', role: 'warden' });
    const girlsWarden = await createUser({ name: 'Girls Warden', email: 'gpw@college.edu', role: 'warden' });
    const security = await createUser({ name: 'Gate Security', email: 'secpic@college.edu', role: 'security' });

    await WardenAssignment.create({ wardenId: boysWarden.user._id, blockIds: [boysBlock._id], levels: ['UG'], role: 'primary' });
    await WardenAssignment.create({ wardenId: girlsWarden.user._id, blockIds: [girlsBlock._id], levels: ['UG'], role: 'primary' });

    const stud = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'PIC01',
      email: 'pic01@college.edu',
      name: 'Photo Student',
    });
    const otherStud = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'PIC02',
      email: 'pic02@college.edu',
      name: 'Other Student',
    });

    const pngBuf = await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 20, g: 140, b: 120 } },
    })
      .png()
      .toBuffer();

    // Must give consent
    const noConsentRes = await request(app)
      .post('/api/auth/profile-photo')
      .set('Authorization', `Bearer ${stud.token}`)
      .field('consent', 'false')
      .attach('photo', pngBuf, 'me.png');
    expect(noConsentRes.status).toBe(400);

    const uploadRes = await request(app)
      .post('/api/auth/profile-photo')
      .set('Authorization', `Bearer ${stud.token}`)
      .field('consent', 'true')
      .attach('photo', pngBuf, 'me.png');
    expect(uploadRes.status).toBe(200);
    const fileId = uploadRes.body.data.user.profilePhoto.fileId;

    // Owner, security, and student's warden in scope CAN view; other student and wrong-scope warden get 403
    expect((await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${stud.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${security.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${boysWarden.token}`)).status).toBe(200);
    expect((await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${otherStud.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/files/${fileId}`).set('Authorization', `Bearer ${girlsWarden.token}`)).status).toBe(403);

    // Brute-force lockout after 5 wrong code guesses on a pass
    const genRes = await request(app)
      .post('/api/outpasses/generate')
      .set('Authorization', `Bearer ${boysWarden.token}`)
      .send({
        rollNumber: 'PIC01',
        from: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        to: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        reasonCategory: 'Other',
      });
    const passId = genRes.body.data.outPass._id;

    for (let i = 0; i < 5; i += 1) {
      const bad = await request(app)
        .post('/api/gate/verify')
        .set('Authorization', `Bearer ${security.token}`)
        .send({ passId, code: '000000' });
      expect(bad.status).toBe(200);
      expect(bad.body.data.verification.valid).toBe(false);
    }

    // 6th attempt returns 423 Locked
    const lockedRes = await request(app)
      .post('/api/gate/verify')
      .set('Authorization', `Bearer ${security.token}`)
      .send({ passId, code: '000000' });
    expect(lockedRes.status).toBe(423);
  });
});
