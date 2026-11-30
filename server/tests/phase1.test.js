const request = require('supertest');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { loadEnv } = require('../src/config/env');
const { User } = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const AuditLog = require('../src/models/AuditLog');
const ManagementContact = require('../src/models/ManagementContact');
const { MaintenanceWorker } = require('../src/models/MaintenanceWorker');
const { generateVerificationToken, generatePasswordResetToken } = require('../src/utils/tokens');

const STRONG_PASSWORD = 'Password@123!';

async function createVerifiedUser({
  name = 'Test User',
  email,
  role = 'student',
  hostelBlock = 'Block-A',
  hostelBlocks = [],
  isActive = true,
  emailVerified = true,
} = {}) {
  const passwordHash = await bcrypt.hash(STRONG_PASSWORD, 12);
  return User.create({
    name,
    email,
    passwordHash,
    role,
    hostelBlock,
    hostelBlocks,
    isActive,
    emailVerified,
  });
}

async function loginAndGetTokens({ email, password = STRONG_PASSWORD, ip = '10.0.0.1', mobile = false }) {
  const req = request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', ip);

  if (mobile) {
    req.set('X-Client', 'mobile');
  }

  const res = await req.send({ email, password });
  return res;
}

describe('Phase 1 — Health, Auth, RBAC, Lockout, Contacts & Maintenance Directory', () => {
  test('GET /api/health returns service status and DB state without auth', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.dbState).toBe('connected');
  });

  test('Public signup creates student only, rejects role field, rejects non-allowed domain, and blocks unverified login', async () => {
    // 1. Role field rejected by strict zod schema
    const roleInjectRes = await request(app).post('/api/auth/register').send({
      name: 'Sneaky User',
      email: 'sneaky@college.edu',
      password: STRONG_PASSWORD,
      role: 'admin',
    });
    expect(roleInjectRes.status).toBe(400);
    expect(roleInjectRes.body.success).toBe(false);

    // 2. Non-allowed domain rejected
    const badDomainRes = await request(app).post('/api/auth/register').send({
      name: 'External User',
      email: 'outsider@gmail.com',
      password: STRONG_PASSWORD,
    });
    expect(badDomainRes.status).toBe(403);

    // 3. Valid signup creates student with emailVerified=false
    const validRes = await request(app).post('/api/auth/register').send({
      name: 'Priya Student',
      email: 'priya@college.edu',
      password: STRONG_PASSWORD,
      hostelBlock: 'Block-G1',
    });
    expect(validRes.status).toBe(201);
    expect(validRes.body.data.user.role).toBe('student');
    expect(validRes.body.data.user.emailVerified).toBe(false);

    // 4. Unverified user cannot log in
    const unverifiedLogin = await loginAndGetTokens({ email: 'priya@college.edu' });
    expect(unverifiedLogin.status).toBe(403);

    // 5. Simulate email verification with fresh token -> login succeeds
    const userDoc = await User.findOne({ email: 'priya@college.edu' }).select(
      '+verificationTokenHash +verificationExpiresAt'
    );
    const { rawToken, tokenHash, expiresAt } = generateVerificationToken();
    userDoc.verificationTokenHash = tokenHash;
    userDoc.verificationExpiresAt = expiresAt;
    await userDoc.save();

    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: rawToken });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.emailVerified).toBe(true);

    const verifiedLogin = await loginAndGetTokens({ email: 'priya@college.edu' });
    expect(verifiedLogin.status).toBe(200);
    expect(verifiedLogin.body.data.accessToken).toBeTruthy();
  });

  test('Student cannot promote users or read maintenance workers', async () => {
    const student = await createVerifiedUser({
      email: 'stud1@college.edu',
      role: 'student',
    });
    const loginRes = await loginAndGetTokens({ email: student.email, mobile: true });
    const token = loginRes.body.data.accessToken;

    const promoteRes = await request(app)
      .patch(`/api/admin/users/${student._id}/role`)
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'admin' });
    expect(promoteRes.status).toBe(403);

    const workersRes = await request(app)
      .get('/api/maintenance-workers')
      .set('Authorization', `Bearer ${token}`);
    expect(workersRes.status).toBe(403);
  });

  test('Refresh token rotation works, reused old token is rejected, and logout revokes token', async () => {
    await createVerifiedUser({ email: 'rot@college.edu', role: 'student' });

    // Mobile flow
    const loginRes = await loginAndGetTokens({ email: 'rot@college.edu', mobile: true });
    expect(loginRes.status).toBe(200);
    const firstRefresh = loginRes.body.data.refreshToken;
    expect(firstRefresh).toBeTruthy();

    // Missing X-Requested-With header must be rejected on /refresh and /logout
    const missingHeaderRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('X-Client', 'mobile')
      .send({ refreshToken: firstRefresh });
    expect(missingHeaderRefresh.status).toBe(403);

    const missingHeaderLogout = await request(app)
      .post('/api/auth/logout')
      .send({ refreshToken: firstRefresh });
    expect(missingHeaderLogout.status).toBe(403);

    // Rotate refresh token
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Client', 'mobile')
      .send({ refreshToken: firstRefresh });
    expect(refreshRes.status).toBe(200);
    const secondRefresh = refreshRes.body.data.refreshToken;
    expect(secondRefresh).toBeTruthy();
    expect(secondRefresh).not.toBe(firstRefresh);

    // Reusing the already-rotated first token must fail AND revoke the family
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Client', 'mobile')
      .send({ refreshToken: firstRefresh });
    expect(reuseRes.status).toBe(401);

    // Subsequent use of secondRefresh fails because family was revoked on reuse
    const revokedFamilyRes = await request(app)
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Client', 'mobile')
      .send({ refreshToken: secondRefresh });
    expect(revokedFamilyRes.status).toBe(401);

    // Web cookie flow + logout revocation
    const webLogin = await loginAndGetTokens({ email: 'rot@college.edu', mobile: false });
    expect(webLogin.status).toBe(200);
    const setCookies = webLogin.headers['set-cookie'];
    expect(setCookies).toBeDefined();
    expect(setCookies[0]).toMatch(/HttpOnly/i);
    expect(setCookies[0]).toMatch(/Secure/i);
    expect(setCookies[0]).toMatch(/SameSite=Lax/i);

    const cookiePair = setCookies[0].split(';')[0];
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Cookie', cookiePair);
    expect(logoutRes.status).toBe(200);

    const afterLogoutRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Cookie', cookiePair);
    expect(afterLogoutRefresh.status).toBe(401);
  });

  test('Lockout after 5 failures is scoped to account+IP and admin can unlock', async () => {
    const admin = await createVerifiedUser({ email: 'admin@college.edu', role: 'admin' });
    const victim = await createVerifiedUser({ email: 'victim@college.edu', role: 'student' });

    const attackerIp = '203.0.113.50';
    const legitimateIp = '198.51.100.10';

    for (let i = 0; i < 5; i += 1) {
      const failRes = await loginAndGetTokens({
        email: victim.email,
        password: 'Wrong@Password1',
        ip: attackerIp,
      });
      expect(failRes.status).toBe(401);
    }

    // 6th attempt from attacker IP with even the real password is locked (423)
    const lockedRes = await loginAndGetTokens({
      email: victim.email,
      password: STRONG_PASSWORD,
      ip: attackerIp,
    });
    expect(lockedRes.status).toBe(423);

    // Victim logging in from a different IP still succeeds
    const otherIpRes = await loginAndGetTokens({
      email: victim.email,
      password: STRONG_PASSWORD,
      ip: legitimateIp,
    });
    expect(otherIpRes.status).toBe(200);

    // Re-lock from attacker IP and verify admin unlock clears it
    const adminLogin = await loginAndGetTokens({ email: admin.email, ip: legitimateIp });
    const adminToken = adminLogin.body.data.accessToken;

    const unlockRes = await request(app)
      .patch(`/api/admin/users/${victim._id}/unlock`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(unlockRes.status).toBe(200);

    const afterUnlockRes = await loginAndGetTokens({
      email: victim.email,
      password: STRONG_PASSWORD,
      ip: attackerIp,
    });
    expect(afterUnlockRes.status).toBe(200);

    const audit = await AuditLog.findOne({ action: 'USER_UNLOCKED', targetId: victim._id });
    expect(audit).toBeTruthy();
  });

  test('Worker without consentGiven cannot be listed and phone is hidden from unauthenticated requests', async () => {
    const admin = await createVerifiedUser({ email: 'admin2@college.edu', role: 'admin' });
    const warden = await createVerifiedUser({
      email: 'warden2@college.edu',
      role: 'warden',
      hostelBlocks: ['Block-A'],
    });

    await MaintenanceWorker.create({
      trade: 'electrician',
      name: 'Unconsented Worker',
      phone: '+91-9000011111',
      consentGiven: false,
    });

    await MaintenanceWorker.create({
      trade: 'plumber',
      name: 'Consented Worker',
      phone: '+91-9000022222',
      consentGiven: true,
      consentRecordedBy: admin._id,
      isVerified: true,
      verifiedBy: admin._id,
      verifiedAt: new Date(),
    });

    // Unauthenticated request gets 401 and zero phone data
    const unauthRes = await request(app).get('/api/maintenance-workers');
    expect(unauthRes.status).toBe(401);
    expect(JSON.stringify(unauthRes.body)).not.toContain('+91-90000');

    // Warden sees only consented worker
    const wardenLogin = await loginAndGetTokens({ email: warden.email });
    const wardenRes = await request(app)
      .get('/api/maintenance-workers')
      .set('Authorization', `Bearer ${wardenLogin.body.data.accessToken}`);
    expect(wardenRes.status).toBe(200);
    expect(wardenRes.body.data.workers).toHaveLength(1);
    expect(wardenRes.body.data.workers[0].name).toBe('Consented Worker');
    expect(wardenRes.body.data.workers[0].phone).toBe('+91-9000022222');
  });

  test('Soft delete and audit log entries are recorded for role changes, worker verify, and deletes', async () => {
    const admin = await createVerifiedUser({ email: 'admin3@college.edu', role: 'admin' });
    const targetUser = await createVerifiedUser({ email: 'promote@college.edu', role: 'student' });

    const adminLogin = await loginAndGetTokens({ email: admin.email });
    const adminToken = adminLogin.body.data.accessToken;

    // 1. Role change creates AuditLog
    const roleRes = await request(app)
      .patch(`/api/admin/users/${targetUser._id}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'warden', hostelBlocks: ['Block-A', 'Block-C'] });
    expect(roleRes.status).toBe(200);
    expect(roleRes.body.data.user.role).toBe('warden');

    const roleAudit = await AuditLog.findOne({
      action: 'USER_ROLE_CHANGED',
      targetId: targetUser._id,
    });
    expect(roleAudit).toBeTruthy();
    expect(roleAudit.before.role).toBe('student');
    expect(roleAudit.after.role).toBe('warden');

    // 2. Worker create + verify + soft delete
    const createWorkerRes = await request(app)
      .post('/api/maintenance-workers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        trade: 'carpenter',
        name: 'Murugan C',
        phone: '+91-9888877777',
        consentGiven: true,
      });
    expect(createWorkerRes.status).toBe(201);
    const workerId = createWorkerRes.body.data.worker._id;

    const verifyRes = await request(app)
      .patch(`/api/maintenance-workers/${workerId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isVerified: true });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.worker.isVerified).toBe(true);

    const verifyAudit = await AuditLog.findOne({ action: 'WORKER_VERIFIED', targetId: workerId });
    expect(verifyAudit).toBeTruthy();

    const deleteRes = await request(app)
      .delete(`/api/maintenance-workers/${workerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteRes.status).toBe(200);

    // Default query hides soft-deleted worker
    const defaultFound = await MaintenanceWorker.findById(workerId);
    expect(defaultFound).toBeNull();

    // Explicitly including deleted shows deletedAt & deletedBy
    const deletedDoc = await MaintenanceWorker.findById(workerId).setOptions({ includeDeleted: true });
    expect(deletedDoc.deletedAt).toBeTruthy();
    expect(deletedDoc.deletedBy.toString()).toBe(admin._id.toString());

    const deleteAudit = await AuditLog.findOne({ action: 'WORKER_DELETED', targetId: workerId });
    expect(deleteAudit).toBeTruthy();

    // 3. Management contact soft delete
    const contact = await ManagementContact.create({
      title: 'Dean Student Affairs',
      name: 'Dr. Ramesh',
      phone: '+91-9444400000',
      office: 'Admin Block',
      order: 1,
    });
    const delContactRes = await request(app)
      .delete(`/api/management-contacts/${contact._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delContactRes.status).toBe(200);
    expect(await ManagementContact.findById(contact._id)).toBeNull();
  });

  test('TRUST_PROXY uses client IP from X-Forwarded-For for rate limiter and lockout', async () => {
    expect(app.get('trust proxy')).toBe(1);

    const user = await createVerifiedUser({ email: 'proxyuser@college.edu', role: 'student' });

    // Rate limiter isolates by X-Forwarded-For IP (forgotPasswordLimiter allows 5 requests per 15m)
    const rateIp1 = '203.0.113.200';
    const rateIp2 = '203.0.113.201';
    for (let i = 0; i < 5; i += 1) {
      const okRes = await request(app)
        .post('/api/auth/forgot-password')
        .set('X-Forwarded-For', rateIp1)
        .send({ email: 'nobody@college.edu' });
      expect(okRes.status).toBe(200);
    }

    const limitedRes = await request(app)
      .post('/api/auth/forgot-password')
      .set('X-Forwarded-For', rateIp1)
      .send({ email: 'nobody@college.edu' });
    expect(limitedRes.status).toBe(429);

    const differentIpRes = await request(app)
      .post('/api/auth/forgot-password')
      .set('X-Forwarded-For', rateIp2)
      .send({ email: 'nobody@college.edu' });
    expect(differentIpRes.status).toBe(200);

    // Lockout isolates by client IP resolved via trust proxy = 1
    for (let i = 0; i < 5; i += 1) {
      const fail = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', rateIp1)
        .send({ email: user.email, password: 'Wrong@Password1' });
      expect(fail.status).toBe(401);
    }
    const locked = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', rateIp1)
      .send({ email: user.email, password: STRONG_PASSWORD });
    expect(locked.status).toBe(423);

    const unlockedIp = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', rateIp2)
      .send({ email: user.email, password: STRONG_PASSWORD });
    expect(unlockedIp.status).toBe(200);
  });

  test('Forgot/reset password uses hashed 1-hour token, returns uniform response, and revokes all refresh tokens', async () => {
    const user = await createVerifiedUser({ email: 'resetme@college.edu', role: 'student' });

    const loginRes = await loginAndGetTokens({ email: user.email, mobile: true });
    expect(loginRes.status).toBe(200);
    const activeRefreshToken = loginRes.body.data.refreshToken;

    // Uniform response for non-existent vs existing email
    const unknownRes = await request(app)
      .post('/api/auth/forgot-password')
      .set('X-Forwarded-For', '198.51.100.40')
      .send({ email: 'doesnotexist@college.edu' });
    const knownRes = await request(app)
      .post('/api/auth/forgot-password')
      .set('X-Forwarded-For', '198.51.100.41')
      .send({ email: user.email });

    expect(unknownRes.status).toBe(200);
    expect(knownRes.status).toBe(200);
    expect(unknownRes.body.message).toBe(knownRes.body.message);

    // Verify stored token is hashed and expires in ~1 hour
    const storedUser = await User.findById(user._id).select(
      '+resetPasswordTokenHash +resetPasswordExpiresAt'
    );
    expect(storedUser.resetPasswordTokenHash).toBeTruthy();
    const diffMs = storedUser.resetPasswordExpiresAt.getTime() - Date.now();
    expect(diffMs).toBeGreaterThan(55 * 60 * 1000);
    expect(diffMs).toBeLessThanOrEqual(60 * 60 * 1000 + 5000);

    // Expired reset token is rejected
    const expired = generatePasswordResetToken();
    storedUser.resetPasswordTokenHash = expired.tokenHash;
    storedUser.resetPasswordExpiresAt = new Date(Date.now() - 1000);
    await storedUser.save();

    const expiredResetRes = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.41')
      .send({ token: expired.rawToken, password: 'NewStrong@Password1!' });
    expect(expiredResetRes.status).toBe(400);

    // Valid reset token succeeds and revokes all refresh tokens
    const fresh = generatePasswordResetToken();
    storedUser.resetPasswordTokenHash = fresh.tokenHash;
    storedUser.resetPasswordExpiresAt = fresh.expiresAt;
    await storedUser.save();

    const newPassword = 'NewStrong@Password1!';
    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.41')
      .send({ token: fresh.rawToken, password: newPassword });
    expect(resetRes.status).toBe(200);

    // Old refresh token is now revoked
    const refreshAfterReset = await request(app)
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Client', 'mobile')
      .send({ refreshToken: activeRefreshToken });
    expect(refreshAfterReset.status).toBe(401);

    const remainingActiveTokens = await RefreshToken.countDocuments({
      userId: user._id,
      revokedAt: null,
    });
    expect(remainingActiveTokens).toBe(0);

    // Old password fails, new password works
    const oldPassLogin = await loginAndGetTokens({ email: user.email, password: STRONG_PASSWORD });
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await loginAndGetTokens({ email: user.email, password: newPassword });
    expect(newPassLogin.status).toBe(200);
  });

  test('COOKIE_SECURE is required to be true in production and AuditLog blocks mutations', async () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        COOKIE_SECURE: 'false',
      })
    ).toThrow(/COOKIE_SECURE/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        COOKIE_SECURE: undefined,
      })
    ).toThrow(/COOKIE_SECURE/);

    const prodConfig = loadEnv({
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
    });
    expect(prodConfig.COOKIE_SECURE).toBe(true);

    const entry = await AuditLog.create({
      actorRole: 'admin',
      action: 'TEST_IMMUTABLE',
      targetModel: 'User',
    });
    await expect(AuditLog.updateOne({ _id: entry._id }, { action: 'TAMPERED' })).rejects.toThrow(
      /immutable/i
    );
    await expect(AuditLog.deleteOne({ _id: entry._id })).rejects.toThrow(/immutable/i);
  });
});
