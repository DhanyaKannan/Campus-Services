const request = require('supertest');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { User } = require('../src/models/User');
const { FoodPost } = require('../src/models/FoodPost');
const { FoodClaim } = require('../src/models/FoodClaim');
const { Complaint } = require('../src/models/Complaint');
const { MaintenanceWorker } = require('../src/models/MaintenanceWorker');
const { FreelancerProfile } = require('../src/models/FreelancerProfile');
const { signAccessToken } = require('../src/utils/tokens');

const STRONG_PASSWORD = 'Password@123!';
let cachedHash = null;

async function createUserWithToken({
  name = 'User',
  email,
  role = 'student',
  phone = '+91-9800000000',
  hostelBlock = 'Block-A',
}) {
  if (!cachedHash) {
    cachedHash = await bcrypt.hash(STRONG_PASSWORD, 12);
  }
  const user = await User.create({
    name,
    email,
    passwordHash: cachedHash,
    role,
    phone,
    hostelBlock,
    isActive: true,
    emailVerified: true,
  });
  return { user, token: signAccessToken(user) };
}

describe('Campus Services Improvements — Cancel Claim, Profile & Security, Notifications', () => {
  test('POST /api/food-claims/:id/cancel returns portions with zero strike, rejects non-owner and expired claims', async () => {
    const staff = await createUserWithToken({ name: 'Mess Staff', email: 'mess@rvscas.com', role: 'staff' });
    const student1 = await createUserWithToken({ name: 'Arun', email: 'arun@rvscas.com', role: 'student' });
    const student2 = await createUserWithToken({ name: 'Bala', email: 'bala@rvscas.com', role: 'student' });

    const now = Date.now();
    const post = await FoodPost.create({
      postedBy: staff.user._id,
      title: 'Evening Chapati & Dal',
      source: 'mess',
      itemsDescription: 'Fresh chapati and dal tadka',
      dietaryType: 'veg',
      totalPortions: 5,
      remainingPortions: 5,
      pickupLocation: 'Main Mess Hall',
      contactPhone: '+91-9800011111',
      cookedAt: new Date(now - 20 * 60 * 1000),
      safeUntil: new Date(now + 120 * 60 * 1000),
      status: 'available',
    });

    // Claim 2 portions
    const claimRes = await request(app)
      .post(`/api/food-posts/${post._id}/claim`)
      .set('Authorization', `Bearer ${student1.token}`)
      .send({ portions: 2, acknowledgedDisclaimer: true });
    expect(claimRes.status).toBe(201);
    const claimId = claimRes.body.data.claim._id;

    // Non-owner cannot cancel
    const forbiddenRes = await request(app)
      .post(`/api/food-claims/${claimId}/cancel`)
      .set('Authorization', `Bearer ${student2.token}`);
    expect(forbiddenRes.status).toBe(403);

    // Owner cancels cleanly
    const cancelRes = await request(app)
      .post(`/api/food-claims/${claimId}/cancel`)
      .set('Authorization', `Bearer ${student1.token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.claim.status).toBe('cancelled');

    const refreshedPost = await FoodPost.findById(post._id);
    expect(refreshedPost.remainingPortions).toBe(5);
    expect(refreshedPost.status).toBe('available');

    const refreshedStudent = await User.findById(student1.user._id);
    expect(refreshedStudent.noShowStrikes).toBe(0);

    // Cancelling an already cancelled claim returns 409
    const doubleCancelRes = await request(app)
      .post(`/api/food-claims/${claimId}/cancel`)
      .set('Authorization', `Bearer ${student1.token}`);
    expect(doubleCancelRes.status).toBe(409);

    // Expired claim cannot be cancelled
    const expiredClaim = await FoodClaim.create({
      foodPostId: post._id,
      claimedBy: student2.user._id,
      portions: 1,
      pickupCode: 'ABC234',
      status: 'claimed',
      claimExpiresAt: new Date(now - 5 * 60 * 1000),
      acknowledgedDisclaimer: true,
    });
    const expiredRes = await request(app)
      .post(`/api/food-claims/${expiredClaim._id}/cancel`)
      .set('Authorization', `Bearer ${student2.token}`);
    expect(expiredRes.status).toBe(409);
  });

  test('Profile update, change-password, and logout-all revoke active refresh sessions', async () => {
    const { user } = await createUserWithToken({
      name: 'Divya',
      email: 'divya@rvscas.com',
      role: 'student',
    });

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/auth/login')
      .send({ email: user.email, password: STRONG_PASSWORD });
    expect(loginRes.status).toBe(200);
    const accessToken = loginRes.body.data.accessToken;

    // Update profile
    const patchRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Divya K', phone: '+91-9444455555' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.name).toBe('Divya K');
    expect(patchRes.body.data.user.phone).toBe('+91-9444455555');

    // Wrong current password returns 401
    const wrongPassRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'WrongPassword@1', newPassword: 'NewStrong@999' });
    expect(wrongPassRes.status).toBe(401);

    // Valid password change revokes refresh tokens
    const changeRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: STRONG_PASSWORD, newPassword: 'NewStrong@999' });
    expect(changeRes.status).toBe(200);

    const refreshAfterChange = await agent
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(refreshAfterChange.status).toBe(401);

    // Log in with new password then test logout-all
    const agent2 = request.agent(app);
    const login2Res = await agent2
      .post('/api/auth/login')
      .send({ email: user.email, password: 'NewStrong@999' });
    expect(login2Res.status).toBe(200);
    const token2 = login2Res.body.data.accessToken;

    const logoutAllRes = await request(app)
      .post('/api/auth/logout-all')
      .set('Authorization', `Bearer ${token2}`);
    expect(logoutAllRes.status).toBe(200);

    const refreshAfterLogoutAll = await agent2
      .post('/api/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(refreshAfterLogoutAll.status).toBe(401);
  });

  test('Notifications are generated on complaint status, food takedown, and freelancer requests, and support mark-read', async () => {
    const admin = await createUserWithToken({ name: 'Admin', email: 'nadmin@rvscas.com', role: 'admin' });
    const student = await createUserWithToken({ name: 'Karthik', email: 'karthik@rvscas.com', role: 'student' });
    const freelancerUser = await createUserWithToken({ name: 'Priya', email: 'priya@rvscas.com', role: 'student' });

    // 1. Complaint assigned + status updated
    const worker = await MaintenanceWorker.create({
      name: 'Ramesh',
      trade: 'electrician',
      phone: '+91-9888877777',
      hostelBlocks: ['Block-A'],
      availability: 'available',
      consentGiven: true,
      isVerified: true,
    });

    const complaint = await Complaint.create({
      studentId: student.user._id,
      title: 'Ceiling fan not spinning',
      description: 'Room 204 ceiling fan stopped working',
      category: 'Electrical',
      hostelBlock: 'Block-A',
      roomNumber: '204',
      priority: 'medium',
      status: 'open',
      statusHistory: [{ status: 'open', updatedBy: student.user._id, note: 'Created' }],
    });

    const assignRes = await request(app)
      .patch(`/api/complaints/${complaint._id}/assign`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ workerId: worker._id });
    expect(assignRes.status).toBe(200);

    // 2. Food post takedown with active claim
    const now = Date.now();
    const post = await FoodPost.create({
      postedBy: admin.user._id,
      title: 'Paneer Rice Bowl',
      source: 'event',
      itemsDescription: 'Fresh paneer rice',
      dietaryType: 'veg',
      totalPortions: 4,
      remainingPortions: 4,
      pickupLocation: 'Block A Lobby',
      contactPhone: '+91-9777766666',
      cookedAt: new Date(now - 10 * 60 * 1000),
      safeUntil: new Date(now + 90 * 60 * 1000),
      status: 'available',
    });

    await request(app)
      .post(`/api/food-posts/${post._id}/claim`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ portions: 1, acknowledgedDisclaimer: true });

    const takedownRes = await request(app)
      .post(`/api/food-posts/${post._id}/takedown`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Quality concern reported' });
    expect(takedownRes.status).toBe(200);

    // 3. Freelancer contact request + response
    const profile = await FreelancerProfile.create({
      studentId: freelancerUser.user._id,
      headline: 'UI/UX & Poster Designer',
      category: 'Graphic Design',
      skills: ['Figma', 'Illustrator'],
      bio: 'Designs event posters and flyers',
      pricingNote: 'Rs. 300/poster',
      isVerified: true,
      isVisible: true,
    });

    const contactRes = await request(app)
      .post(`/api/freelancers/${profile._id}/contact-requests`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ message: 'Need a club fest poster by Friday' });
    expect(contactRes.status).toBe(201);
    const reqId = contactRes.body.data.contactRequest._id;

    // Freelancer sees incoming notification
    const freelancerNotifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${freelancerUser.token}`);
    expect(freelancerNotifRes.status).toBe(200);
    expect(freelancerNotifRes.body.data.unreadCount).toBe(1);
    expect(freelancerNotifRes.body.data.notifications[0].type).toBe('freelancer');

    // Freelancer accepts request -> student gets notification
    const acceptRes = await request(app)
      .patch(`/api/freelancers/me/requests/${reqId}`)
      .set('Authorization', `Bearer ${freelancerUser.token}`)
      .send({ status: 'accepted' });
    expect(acceptRes.status).toBe(200);

    // Student lists notifications (complaint assigned, food takedown, contact accepted = 3 unread)
    const studentNotifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${student.token}`);
    expect(studentNotifRes.status).toBe(200);
    expect(studentNotifRes.body.data.unreadCount).toBe(3);

    const firstId = studentNotifRes.body.data.notifications[0]._id;
    const markOneRes = await request(app)
      .patch(`/api/notifications/${firstId}/read`)
      .set('Authorization', `Bearer ${student.token}`);
    expect(markOneRes.status).toBe(200);
    expect(markOneRes.body.data.notification.readAt).toBeTruthy();

    const markAllRes = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${student.token}`);
    expect(markAllRes.status).toBe(200);

    const finalCheckRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${student.token}`);
    expect(finalCheckRes.body.data.unreadCount).toBe(0);
  });
});
