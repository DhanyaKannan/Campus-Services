const request = require('supertest');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { User } = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const { MaintenanceWorker } = require('../src/models/MaintenanceWorker');
const { Complaint } = require('../src/models/Complaint');
const { FoodPost } = require('../src/models/FoodPost');
const { FoodClaim } = require('../src/models/FoodClaim');
const { EventVendor } = require('../src/models/EventVendor');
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

describe('Phase 4 — Event Vendors, Student Freelancers, Admin Analytics & Audit Logs', () => {
  test('Event vendors hide unverified/unconsented records from non-admins and enforce admin CRUD/verify', async () => {
    const admin = await createUserWithToken({ email: 'vadmin@college.edu', role: 'admin' });
    const student = await createUserWithToken({ email: 'vstud@college.edu', role: 'student' });

    // 1. Unverified & unconsented vendor
    const unconsented = await EventVendor.create({
      businessName: 'Hidden Sound Co',
      category: 'Sound and Lighting',
      contactPerson: 'Ravi',
      phone: '+91-9111100001',
      consentGiven: false,
      isVerified: false,
    });

    // 2. Consented but unverified vendor
    await EventVendor.create({
      businessName: 'Pending Decor Co',
      category: 'Stage and Tent/Decor',
      contactPerson: 'Kiran',
      phone: '+91-9111100002',
      consentGiven: true,
      consentRecordedBy: admin.user._id,
      isVerified: false,
    });

    // 3. Verified & consented vendor
    const verifiedRes = await request(app)
      .post('/api/event-vendors')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        businessName: 'Campus Stage Pro',
        category: 'Stage and Tent/Decor',
        contactPerson: 'Suresh',
        phone: '+91-9111100003',
        priceRange: 'Rs. 5000 - 15000',
        campusTags: ['Auditorium', 'OAT'],
        consentGiven: true,
      });
    expect(verifiedRes.status).toBe(201);
    const verifiedVendorId = verifiedRes.body.data.vendor._id;

    // Student cannot create or verify vendors
    const studCreate = await request(app)
      .post('/api/event-vendors')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        businessName: 'Rogue Vendor',
        category: 'Logistics/Other',
        contactPerson: 'X',
        phone: '+91-9999999999',
        consentGiven: true,
      });
    expect(studCreate.status).toBe(403);

    const studVerify = await request(app)
      .patch(`/api/event-vendors/${verifiedVendorId}/verify`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ isVerified: true });
    expect(studVerify.status).toBe(403);

    // Admin verifies Campus Stage Pro
    const adminVerify = await request(app)
      .patch(`/api/event-vendors/${verifiedVendorId}/verify`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isVerified: true });
    expect(adminVerify.status).toBe(200);

    // Non-admin only sees verified + consented vendor
    const studList = await request(app)
      .get('/api/event-vendors')
      .set('Authorization', `Bearer ${student.token}`);
    expect(studList.status).toBe(200);
    expect(studList.body.data.vendors).toHaveLength(1);
    expect(studList.body.data.vendors[0].businessName).toBe('Campus Stage Pro');
    expect(studList.body.data.vendors[0].phone).toBe('+91-9111100003');

    // Admin viewing unconsented vendor still sees phone masked (null) when consentGiven is false
    const adminUnconsented = await request(app)
      .get(`/api/event-vendors/${unconsented._id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminUnconsented.status).toBe(200);
    expect(adminUnconsented.body.data.vendor.phone).toBeNull();
  });

  test('Freelancer showPhone privacy, role restrictions, suspend, and contact request flow', async () => {
    const admin = await createUserWithToken({ email: 'fadmin@college.edu', role: 'admin' });
    const staff = await createUserWithToken({ email: 'fstaff@college.edu', role: 'staff' });
    const freelancerUser = await createUserWithToken({
      name: 'Divya Dev',
      email: 'divya@college.edu',
      role: 'student',
      phone: '+91-9777711111',
    });
    const clientStudent = await createUserWithToken({
      name: 'Karthik Buyer',
      email: 'karthik@college.edu',
      role: 'student',
      phone: '+91-9777722222',
    });

    // Staff cannot create a student freelancer profile
    const staffUpsert = await request(app)
      .put('/api/freelancers/me')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        headline: 'Staff trying freelancer',
        category: 'Other',
      });
    expect(staffUpsert.status).toBe(403);

    // Student creates profile with showPhone: false
    const createProf = await request(app)
      .put('/api/freelancers/me')
      .set('Authorization', `Bearer ${freelancerUser.token}`)
      .send({
        headline: 'React & Node Developer',
        category: 'Web/App Development',
        skills: ['React', 'Node.js'],
        portfolioUrls: ['https://example.com/portfolio'],
        pricingModel: 'Per Project',
        rateNotes: 'Starts at Rs. 1500',
        isAvailable: true,
        showPhone: false,
      });
    expect(createProf.status).toBe(200);
    const profileId = createProf.body.data.profile._id;
    // Owner still sees own phone
    expect(createProf.body.data.profile.phone).toBe('+91-9777711111');

    // Other authenticated user sees phone hidden when showPhone is false
    const browseHidden = await request(app)
      .get('/api/freelancers')
      .set('Authorization', `Bearer ${clientStudent.token}`);
    expect(browseHidden.status).toBe(200);
    expect(browseHidden.body.data.freelancers).toHaveLength(1);
    expect(browseHidden.body.data.freelancers[0].phone).toBeNull();
    expect(browseHidden.body.data.freelancers[0].studentId.phone).toBeUndefined();

    // Send contact request flow
    const selfReq = await request(app)
      .post(`/api/freelancers/${profileId}/contact-requests`)
      .set('Authorization', `Bearer ${freelancerUser.token}`)
      .send({ message: 'Self request should fail' });
    expect(selfReq.status).toBe(400);

    const sendReq = await request(app)
      .post(`/api/freelancers/${profileId}/contact-requests`)
      .set('Authorization', `Bearer ${clientStudent.token}`)
      .send({ message: 'Need help building a symposium site' });
    expect(sendReq.status).toBe(201);
    expect(sendReq.body.data.contactRequest.toFreelancer.phone).toBeNull();
    const requestId = sendReq.body.data.contactRequest._id;

    const incomingRes = await request(app)
      .get('/api/freelancers/me/requests')
      .set('Authorization', `Bearer ${freelancerUser.token}`);
    expect(incomingRes.status).toBe(200);
    expect(incomingRes.body.data.requests).toHaveLength(1);

    const acceptRes = await request(app)
      .patch(`/api/freelancers/me/requests/${requestId}`)
      .set('Authorization', `Bearer ${freelancerUser.token}`)
      .send({ status: 'accepted' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.contactRequest.status).toBe('accepted');

    // Enable showPhone -> phone now visible to authenticated users
    await request(app)
      .put('/api/freelancers/me')
      .set('Authorization', `Bearer ${freelancerUser.token}`)
      .send({
        headline: 'React & Node Developer',
        category: 'Web/App Development',
        showPhone: true,
      });

    const browseShown = await request(app)
      .get(`/api/freelancers/${profileId}`)
      .set('Authorization', `Bearer ${clientStudent.token}`);
    expect(browseShown.status).toBe(200);
    expect(browseShown.body.data.freelancer.phone).toBe('+91-9777711111');

    // Non-admin cannot verify or suspend
    const nonAdminVerify = await request(app)
      .patch(`/api/freelancers/${profileId}/verify`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ isVerified: true });
    expect(nonAdminVerify.status).toBe(403);

    // Admin verifies and then suspends -> hidden from non-admins
    await request(app)
      .patch(`/api/freelancers/${profileId}/verify`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isVerified: true });

    const suspendRes = await request(app)
      .patch(`/api/freelancers/${profileId}/suspend`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isSuspended: true, reason: 'Testing suspension' });
    expect(suspendRes.status).toBe(200);

    const afterSuspendList = await request(app)
      .get('/api/freelancers')
      .set('Authorization', `Bearer ${clientStudent.token}`);
    expect(afterSuspendList.body.data.freelancers).toHaveLength(0);
  });

  test('Admin analytics numbers match created records and audit logs support filtering & pagination', async () => {
    const admin = await createUserWithToken({ email: 'anadmin@college.edu', role: 'admin' });
    const student = await createUserWithToken({ email: 'anstud@college.edu', role: 'student' });

    // Non-admin blocked from analytics & audit-logs
    const studAnalytics = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${student.token}`);
    expect(studAnalytics.status).toBe(403);

    const studLogs = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${student.token}`);
    expect(studLogs.status).toBe(403);

    // Workers across trades (1 verified, 2 unverified)
    await MaintenanceWorker.create([
      { trade: 'electrician', name: 'W1', phone: '+91-9000000001', consentGiven: true, isVerified: true },
      { trade: 'electrician', name: 'W2', phone: '+91-9000000002', consentGiven: true, isVerified: false },
      { trade: 'plumber', name: 'W3', phone: '+91-9000000003', consentGiven: true, isVerified: false },
    ]);

    // Pending vendor & pending freelancer
    await EventVendor.create({
      businessName: 'Pending V',
      category: 'Photography and AV',
      contactPerson: 'P',
      phone: '+91-9000000004',
      consentGiven: true,
      isVerified: false,
    });
    await FreelancerProfile.create({
      studentId: student.user._id,
      headline: 'Pending Freelancer',
      category: 'Graphic Design',
      isVerified: false,
      isSuspended: false,
    });

    // Complaints: 1 open overdue (>72h), 1 in_progress, 1 resolved in 4 hours
    const now = Date.now();
    await Complaint.create([
      {
        studentId: student.user._id,
        title: 'Old Open',
        category: 'Electrical',
        hostelBlock: 'Block-A',
        roomNumber: '101',
        description: 'Overdue open complaint',
        status: 'open',
        createdAt: new Date(now - 80 * 60 * 60 * 1000),
      },
      {
        studentId: student.user._id,
        title: 'In Progress',
        category: 'Plumbing',
        hostelBlock: 'Block-A',
        roomNumber: '102',
        description: 'Currently being worked on',
        status: 'in_progress',
      },
      {
        studentId: student.user._id,
        title: 'Resolved Fast',
        category: 'Carpentry',
        hostelBlock: 'Block-A',
        roomNumber: '103',
        description: 'Fixed in 4 hours',
        status: 'resolved',
        createdAt: new Date(now - 10 * 60 * 60 * 1000),
        resolvedAt: new Date(now - 6 * 60 * 60 * 1000),
      },
    ]);

    // Food Rescue: 3 portions rescued (picked_up), 4 portions expired unclaimed waste, 1 no-show
    const expiredPost = await FoodPost.create({
      postedBy: admin.user._id,
      title: 'Expired Lunch',
      source: 'mess',
      itemsDescription: 'Rice',
      dietaryType: 'veg',
      totalPortions: 7,
      remainingPortions: 4,
      unclaimedPortions: 4,
      pickupLocation: 'Mess',
      contactPhone: '+91-9000000005',
      cookedAt: new Date(now - 5 * 60 * 60 * 1000),
      safeUntil: new Date(now - 1 * 60 * 60 * 1000),
      status: 'expired',
      expiredAt: new Date(now - 1 * 60 * 60 * 1000),
    });

    await FoodClaim.create([
      {
        foodPostId: expiredPost._id,
        claimedBy: student.user._id,
        portions: 3,
        pickupCode: 'ABC123',
        status: 'picked_up',
        claimExpiresAt: new Date(now - 2 * 60 * 60 * 1000),
        pickedUpAt: new Date(now - 2 * 60 * 60 * 1000),
        acknowledgedDisclaimer: true,
      },
      {
        foodPostId: expiredPost._id,
        claimedBy: admin.user._id,
        portions: 1,
        pickupCode: 'DEF456',
        status: 'expired_unpicked',
        claimExpiresAt: new Date(now - 2 * 60 * 60 * 1000),
        expiredAt: new Date(now - 2 * 60 * 60 * 1000),
        acknowledgedDisclaimer: true,
      },
    ]);

    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(analyticsRes.status).toBe(200);

    const a = analyticsRes.body.data.analytics;
    expect(a.complaints.total).toBe(3);
    expect(a.complaints.open).toBe(1);
    expect(a.complaints.inProgress).toBe(1);
    expect(a.complaints.resolved).toBe(1);
    expect(a.complaints.overdue).toBe(1);
    expect(a.complaints.averageResolutionHours).toBe(4);

    expect(a.foodRescue.portionsRescued).toBe(3);
    expect(a.foodRescue.portionsExpiredUnclaimed).toBe(4);
    expect(a.foodRescue.noShowCount).toBe(1);

    expect(a.pendingVerifications).toEqual({
      workers: 2,
      vendors: 1,
      freelancers: 1,
    });
    expect(a.countsPerTrade.electrician).toBe(2);
    expect(a.countsPerTrade.plumber).toBe(1);
    expect(a.countsPerTrade.mason).toBe(0);

    // Audit logs filter & pagination
    await AuditLog.create([
      { actorId: admin.user._id, actorRole: 'admin', action: 'VENDOR_VERIFIED', targetModel: 'EventVendor' },
      { actorId: admin.user._id, actorRole: 'admin', action: 'USER_UNLOCKED', targetModel: 'User' },
      { actorId: admin.user._id, actorRole: 'admin', action: 'VENDOR_DELETED', targetModel: 'EventVendor' },
    ]);

    const filteredLogs = await request(app)
      .get('/api/admin/audit-logs?targetModel=EventVendor&limit=1&page=1')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(filteredLogs.status).toBe(200);
    expect(filteredLogs.body.data.logs).toHaveLength(1);
    expect(filteredLogs.body.meta.total).toBe(2);
    expect(filteredLogs.body.meta.totalPages).toBe(2);
  });
});
