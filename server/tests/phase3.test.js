const request = require('supertest');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { User } = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const { FoodPost } = require('../src/models/FoodPost');
const { FoodClaim } = require('../src/models/FoodClaim');
const { signAccessToken } = require('../src/utils/tokens');
const { runFoodRescueCleanup } = require('../src/services/foodRescueCron');

const STRONG_PASSWORD = 'Password@123!';
let cachedHash = null;

async function getPasswordHash() {
  if (!cachedHash) {
    cachedHash = await bcrypt.hash(STRONG_PASSWORD, 12);
  }
  return cachedHash;
}

async function createUserWithToken({ name = 'User', email, role = 'student' }) {
  const passwordHash = await getPasswordHash();
  const user = await User.create({
    name,
    email,
    passwordHash,
    role,
    isActive: true,
    emailVerified: true,
  });
  const token = signAccessToken(user);
  return { user, token };
}

async function createSamplePost({
  postedBy,
  title = 'Hostel Mess Surplus Lunch',
  totalPortions = 10,
  cookedAt = new Date(Date.now() - 30 * 60 * 1000),
  safeUntil = new Date(Date.now() + 2 * 60 * 60 * 1000),
} = {}) {
  return FoodPost.create({
    postedBy,
    title,
    source: 'mess',
    itemsDescription: 'Steamed rice, sambar, poriyal',
    dietaryType: 'veg',
    totalPortions,
    remainingPortions: totalPortions,
    pickupLocation: 'Main Mess Counter 2',
    contactPhone: '+91-9840011223',
    cookedAt,
    safeUntil,
    status: 'available',
  });
}

describe('Phase 3 — Food Rescue (Safety, Transactions, Expiry, Concurrency)', () => {
  test('20 parallel claims of 1 portion on a 10-portion post: 10 succeed (201), 10 fail (409), remainingPortions is 0', async () => {
    const staff = await createUserWithToken({ email: 'mess@college.edu', role: 'staff' });
    const post = await createSamplePost({ postedBy: staff.user._id, totalPortions: 10 });

    const students = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        createUserWithToken({
          name: `Student ${i + 1}`,
          email: `parallel${i + 1}@college.edu`,
          role: 'student',
        })
      )
    );

    const responses = await Promise.all(
      students.map((s, idx) =>
        request(app)
          .post(`/api/food-posts/${post._id}/claim`)
          .set('Authorization', `Bearer ${s.token}`)
          .set('X-Forwarded-For', `10.10.0.${idx + 1}`)
          .send({ portions: 1, acknowledgedDisclaimer: true })
      )
    );

    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(10);
    expect(conflicts).toHaveLength(10);

    const refreshedPost = await FoodPost.findById(post._id);
    expect(refreshedPost.remainingPortions).toBe(0);
    expect(refreshedPost.status).toBe('claimed');

    const claimCount = await FoodClaim.countDocuments({ foodPostId: post._id });
    expect(claimCount).toBe(10);
  });

  test('Claim insert failure rolls back the remainingPortions decrement', async () => {
    const staff = await createUserWithToken({ email: 'rbstaff@college.edu', role: 'staff' });
    const student = await createUserWithToken({ email: 'rbstud@college.edu', role: 'student' });
    const post = await createSamplePost({ postedBy: staff.user._id, totalPortions: 10 });

    const spy = jest.spyOn(FoodClaim, 'create').mockRejectedValueOnce(new Error('Simulated DB insert error'));

    const res = await request(app)
      .post(`/api/food-posts/${post._id}/claim`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ portions: 3, acknowledgedDisclaimer: true });

    spy.mockRestore();
    expect(res.status).toBe(500);

    const refreshedPost = await FoodPost.findById(post._id);
    expect(refreshedPost.remainingPortions).toBe(10);
    expect(refreshedPost.status).toBe('available');
    expect(await FoodClaim.countDocuments({ foodPostId: post._id })).toBe(0);
  });

  test('Lazy expiry blocks expired posts and releases expired unpicked claims on the next claim attempt without cron', async () => {
    const staff = await createUserWithToken({ email: 'lazystaff@college.edu', role: 'staff' });
    const stud1 = await createUserWithToken({ email: 'lazys1@college.edu', role: 'student' });
    const stud2 = await createUserWithToken({ email: 'lazys2@college.edu', role: 'student' });

    // 1. Expired post cannot be listed or claimed
    const expiredPost = await createSamplePost({
      postedBy: staff.user._id,
      title: 'Already Expired Meal',
      totalPortions: 5,
      cookedAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
      safeUntil: new Date(Date.now() - 5 * 60 * 1000),
    });

    const feedRes = await request(app)
      .get('/api/food-posts')
      .set('Authorization', `Bearer ${stud1.token}`);
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.data.posts.some((p) => p._id === String(expiredPost._id))).toBe(false);

    const claimExpiredRes = await request(app)
      .post(`/api/food-posts/${expiredPost._id}/claim`)
      .set('Authorization', `Bearer ${stud1.token}`)
      .send({ portions: 1, acknowledgedDisclaimer: true });
    expect(claimExpiredRes.status).toBe(409);

    // 2. Expired unpicked claim is lazily released inside the next claim transaction
    const livePost = await createSamplePost({
      postedBy: staff.user._id,
      title: 'Live Dinner',
      totalPortions: 3,
    });

    const c1Res = await request(app)
      .post(`/api/food-posts/${livePost._id}/claim`)
      .set('Authorization', `Bearer ${stud1.token}`)
      .send({ portions: 3, acknowledgedDisclaimer: true });
    expect(c1Res.status).toBe(201);

    // Post is now fully claimed; backdate stud1's claimExpiresAt to the past
    await FoodClaim.updateOne(
      { _id: c1Res.body.data.claim._id },
      { $set: { claimExpiresAt: new Date(Date.now() - 60 * 1000) } }
    );

    // stud2 claims 2 portions without cron running -> succeeds because stud1's expired claim is released first
    const c2Res = await request(app)
      .post(`/api/food-posts/${livePost._id}/claim`)
      .set('Authorization', `Bearer ${stud2.token}`)
      .send({ portions: 2, acknowledgedDisclaimer: true });
    expect(c2Res.status).toBe(201);

    const oldClaim = await FoodClaim.findById(c1Res.body.data.claim._id);
    expect(oldClaim.status).toBe('expired_unpicked');

    const updatedPost = await FoodPost.findById(livePost._id);
    expect(updatedPost.remainingPortions).toBe(1);
    expect(updatedPost.status).toBe('partially_claimed');
  });

  test('Cron expires unpicked claims, returns portions, adds strike, records unclaimedPortions, and is idempotent when run twice concurrently', async () => {
    const warden = await createUserWithToken({ email: 'cronwarden@college.edu', role: 'warden' });
    const student = await createUserWithToken({ email: 'cronstud@college.edu', role: 'student' });
    const post = await createSamplePost({ postedBy: warden.user._id, totalPortions: 10 });

    const claimRes = await request(app)
      .post(`/api/food-posts/${post._id}/claim`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ portions: 4, acknowledgedDisclaimer: true });
    expect(claimRes.status).toBe(201);

    // Simulate 35+ minutes elapsed on claim while post is still safe
    await FoodClaim.updateOne(
      { _id: claimRes.body.data.claim._id },
      { $set: { claimExpiresAt: new Date(Date.now() - 2 * 60 * 1000) } }
    );

    // Run cron twice concurrently
    await Promise.all([runFoodRescueCleanup(), runFoodRescueCleanup()]);

    const updatedClaim = await FoodClaim.findById(claimRes.body.data.claim._id);
    expect(updatedClaim.status).toBe('expired_unpicked');

    const updatedPost = await FoodPost.findById(post._id);
    // Portions returned ONCE (10, not 14)
    expect(updatedPost.remainingPortions).toBe(10);
    expect(updatedPost.status).toBe('available');

    const updatedStudent = await User.findById(student.user._id);
    expect(updatedStudent.noShowStrikes).toBe(1);

    // Now expire the post itself and run cron twice
    await FoodPost.updateOne(
      { _id: post._id },
      { $set: { safeUntil: new Date(Date.now() - 60 * 1000) } }
    );
    await Promise.all([runFoodRescueCleanup(), runFoodRescueCleanup()]);

    const expiredPost = await FoodPost.findById(post._id);
    expect(expiredPost.status).toBe('expired');
    expect(expiredPost.unclaimedPortions).toBe(10);
    expect(expiredPost.expiredAt).toBeTruthy();
  });

  test('3 strikes block claiming, 5 wrong pickup attempts lock claim, takedown cancels claims, poster cannot claim own post, and analytics match', async () => {
    const admin = await createUserWithToken({ email: 'fradmin@college.edu', role: 'admin' });
    const staff = await createUserWithToken({ email: 'frstaff@college.edu', role: 'staff' });
    const blockedStudent = await createUserWithToken({ email: 'blocked@college.edu', role: 'student' });
    const goodStudent = await createUserWithToken({ email: 'goodstud@college.edu', role: 'student' });

    const post1 = await createSamplePost({ postedBy: staff.user._id, totalPortions: 10 });

    // 1. Poster cannot claim own post
    const selfClaimRes = await request(app)
      .post(`/api/food-posts/${post1._id}/claim`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ portions: 1, acknowledgedDisclaimer: true });
    expect(selfClaimRes.status).toBe(403);

    // 2. Give blockedStudent 3 strikes in last 30 days via 3 expired claims -> 7-day claim block
    for (let i = 0; i < 3; i += 1) {
      const tempPost = await createSamplePost({ postedBy: staff.user._id, totalPortions: 5 });
      const clRes = await request(app)
        .post(`/api/food-posts/${tempPost._id}/claim`)
        .set('Authorization', `Bearer ${blockedStudent.token}`)
        .send({ portions: 1, acknowledgedDisclaimer: true });
      expect(clRes.status).toBe(201);
      await FoodClaim.updateOne(
        { _id: clRes.body.data.claim._id },
        { $set: { claimExpiresAt: new Date(Date.now() - 1000) } }
      );
      await runFoodRescueCleanup();
    }

    const blockedUserDoc = await User.findById(blockedStudent.user._id);
    expect(blockedUserDoc.noShowStrikes).toBe(3);
    expect(blockedUserDoc.claimBlockedUntil.getTime()).toBeGreaterThan(Date.now());

    const blockedClaimAttempt = await request(app)
      .post(`/api/food-posts/${post1._id}/claim`)
      .set('Authorization', `Bearer ${blockedStudent.token}`)
      .send({ portions: 1, acknowledgedDisclaimer: true });
    expect(blockedClaimAttempt.status).toBe(403);

    // 3. Pickup verification attempt limit (5 failed attempts lock the claim)
    const claimForLockRes = await request(app)
      .post(`/api/food-posts/${post1._id}/claim`)
      .set('Authorization', `Bearer ${goodStudent.token}`)
      .send({ portions: 2, acknowledgedDisclaimer: true });
    expect(claimForLockRes.status).toBe(201);
    const lockClaimId = claimForLockRes.body.data.claim._id;
    const realCode = claimForLockRes.body.data.claim.pickupCode;

    for (let i = 0; i < 4; i += 1) {
      const wrongRes = await request(app)
        .post(`/api/food-claims/${lockClaimId}/verify-pickup`)
        .set('Authorization', `Bearer ${staff.token}`)
        .send({ pickupCode: 'ZZZZZZ' });
      expect(wrongRes.status).toBe(400);
    }

    const fifthWrong = await request(app)
      .post(`/api/food-claims/${lockClaimId}/verify-pickup`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ pickupCode: 'ZZZZZZ' });
    expect(fifthWrong.status).toBe(423);

    const evenRightCodeLocked = await request(app)
      .post(`/api/food-claims/${lockClaimId}/verify-pickup`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ pickupCode: realCode });
    expect(evenRightCodeLocked.status).toBe(423);

    // 4. Successful pickup + Admin takedown on another post cancelling active claims
    const post2 = await createSamplePost({ postedBy: staff.user._id, totalPortions: 6 });
    const validClaimRes = await request(app)
      .post(`/api/food-posts/${post2._id}/claim`)
      .set('Authorization', `Bearer ${goodStudent.token}`)
      .send({ portions: 2, acknowledgedDisclaimer: true });
    expect(validClaimRes.status).toBe(201);

    const verifyOk = await request(app)
      .post(`/api/food-claims/${validClaimRes.body.data.claim._id}/verify-pickup`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ pickupCode: validClaimRes.body.data.claim.pickupCode });
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.data.claim.status).toBe('picked_up');

    // Admin takedown cancels remaining active claims on post1 and writes AuditLog
    const takedownRes = await request(app)
      .post(`/api/food-posts/${post1._id}/takedown`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Food container seal found open' });
    expect(takedownRes.status).toBe(200);
    expect(takedownRes.body.data.cancelledClaimsCount).toBe(1);
    expect(takedownRes.body.data.notifiedUsers).toHaveLength(1);

    const cancelledClaim = await FoodClaim.findById(lockClaimId);
    expect(cancelledClaim.status).toBe('cancelled');

    const audit = await AuditLog.findOne({ action: 'FOOD_POST_TAKEN_DOWN', targetId: post1._id });
    expect(audit).toBeTruthy();

    // 5. Analytics accuracy
    const analyticsRes = await request(app)
      .get('/api/food-posts/analytics')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.analytics.portionsRescued).toBe(2);
    expect(analyticsRes.body.data.analytics.noShowCount).toBe(3);
  });
});
