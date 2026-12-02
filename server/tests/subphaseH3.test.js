const request = require('supertest');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const { env } = require('../src/config/env');
const { User } = require('../src/models/User');
const { HostelBlock } = require('../src/models/HostelBlock');
const { HostelAllocation } = require('../src/models/HostelAllocation');
const { WardenAssignment } = require('../src/models/WardenAssignment');
const { Notice } = require('../src/models/Notice');
const { Mess } = require('../src/models/Mess');
const { DailyMenu } = require('../src/models/DailyMenu');
const { Notification } = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const { signAccessToken } = require('../src/utils/tokens');
const messService = require('../src/services/messService');
const { runMessReminderJob } = require('../src/services/messReminderCron');

const STRONG_PASSWORD = 'Password@123!';
let cachedHash = null;

async function createUser({
  name = 'User',
  email,
  role = 'student',
  phone = '+91-9876543210',
  rollNumber = '',
  allocationStatus = 'legacy',
  canPostNotices = false,
  messId = null,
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
    canPostNotices,
    messId,
    isActive: true,
    emailVerified: true,
  });
  return { user, token: signAccessToken(user) };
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
    roomNumber: '201',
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

function getIstDateKey(offsetDays = 0) {
  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  istNow.setUTCDate(istNow.getUTCDate() + offsetDays);
  return istNow.toISOString().slice(0, 10);
}

describe('Sub-Phase H3 — Hostel Notices and Mess Menu', () => {
  test('Notice poster scope, audience filtering, lazy publish/expiry dates, unread counts, and audit log', async () => {
    const admin = await createUser({ name: 'H3 Admin', email: 'h3admin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'H3-Boys-A', hostelType: 'boys', active: true });
    const girlsBlock = await HostelBlock.create({ name: 'H3-Girls-A', hostelType: 'girls', active: true });

    const wardenBoysUg = await createUser({ name: 'Warden Boys UG', email: 'h3wb@college.edu', role: 'warden' });
    const wardenGirlsUg = await createUser({ name: 'Warden Girls UG', email: 'h3wg@college.edu', role: 'warden' });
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

    const staffDenied = await createUser({ name: 'Staff No Notice', email: 'h3staff1@college.edu', role: 'staff', canPostNotices: false });
    const staffAllowed = await createUser({ name: 'Staff Allowed', email: 'h3staff2@college.edu', role: 'staff', canPostNotices: true });
    const securityUser = await createUser({ name: 'Gate Guard', email: 'h3sec@college.edu', role: 'security' });

    const boyUg = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'H3-BUG-01',
      email: 'h3bug@college.edu',
      name: 'Boy UG',
    });
    const boyPg = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'PG',
      hostelType: 'boys',
      rollNumber: 'H3-BPG-01',
      email: 'h3bpg@college.edu',
      name: 'Boy PG',
    });
    const girlUg = await setupAllocatedStudent({
      adminToken: admin.token,
      block: girlsBlock,
      level: 'UG',
      hostelType: 'girls',
      rollNumber: 'H3-GUG-01',
      email: 'h3gug@college.edu',
      name: 'Girl UG',
    });

    // Security cannot access notices
    const secRes = await request(app)
      .get('/api/notices')
      .set('Authorization', `Bearer ${securityUser.token}`);
    expect(secRes.status).toBe(403);

    // Staff without canPostNotices cannot post
    const staffFail = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${staffDenied.token}`)
      .send({ title: 'Blocked', body: 'Should not publish', type: 'general' });
    expect(staffFail.status).toBe(403);

    // Staff with canPostNotices CAN post
    const staffPost = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${staffAllowed.token}`)
      .send({
        title: 'Mess Timings Update',
        titleTa: 'உணவு நேர அறிவிப்பு',
        body: 'Dinner served until 9 PM today.',
        type: 'mess',
        priority: 'important',
        audience: { roles: ['student'], hostelTypes: ['boys'] },
      });
    expect(staffPost.status).toBe(201);

    // Warden cannot post outside scope (girlsBlock or PG)
    const crossScopeRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({
        title: 'Girls curfew',
        body: 'Outside scope',
        type: 'general',
        audience: { roles: ['student'], hostelTypes: ['girls'], blockIds: [girlsBlock._id] },
      });
    expect(crossScopeRes.status).toBe(403);

    const crossLevelRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({
        title: 'PG Notice',
        body: 'Outside level scope',
        type: 'general',
        audience: { roles: ['student'], blockIds: [boysBlock._id], levels: ['PG'] },
      });
    expect(crossLevelRes.status).toBe(403);

    // Scoped Boys UG warden posts a general notice for Boys UG
    const boysNoticeRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({
        title: 'Water Tank Cleaning',
        body: 'Supply paused 10 AM - 12 PM',
        type: 'general',
        priority: 'normal',
        pinned: true,
        audience: { roles: ['student'], hostelTypes: ['boys'], blockIds: [boysBlock._id], levels: ['UG'] },
      });
    expect(boysNoticeRes.status).toBe(201);
    const boysNoticeId = boysNoticeRes.body.data.notice._id;

    // Notifications created for boyUg only
    const boyUgNotifs = await Notification.find({ userId: boyUg.user._id, refType: 'notice', refId: boysNoticeId });
    expect(boyUgNotifs.length).toBe(1);
    const boyPgNotifs = await Notification.find({ userId: boyPg.user._id, refType: 'notice', refId: boysNoticeId });
    expect(boyPgNotifs.length).toBe(0);

    // Lazy date filtering without cron: future publishAt & past expiresAt should stay hidden
    const futureRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Future Event',
        body: 'Starts tomorrow',
        type: 'event',
        publishAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        startsOn: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
    expect(futureRes.status).toBe(201);

    const expiredNotice = await Notice.create({
      title: 'Already Expired Notice',
      body: 'Should be lazily hidden',
      type: 'general',
      priority: 'normal',
      audience: { roles: ['student'], hostelTypes: [], blockIds: [], levels: [] },
      publishAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() - 5 * 60 * 1000),
      postedBy: admin.user._id,
    });
    expect(expiredNotice._id).toBeDefined();

    // Upcoming holiday event for strip & highlights
    const holidayRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Hostel Annual Day',
        body: 'Cultural night in main auditorium',
        type: 'event',
        priority: 'important',
        startsOn: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        endsOn: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
        audience: { roles: ['student'] },
      });
    expect(holidayRes.status).toBe(201);

    // Audience filtering & unread counts per user
    const boyUgList = await request(app).get('/api/notices').set('Authorization', `Bearer ${boyUg.token}`);
    expect(boyUgList.status).toBe(200);
    const boyUgTitles = boyUgList.body.data.notices.map((n) => n.title);
    expect(boyUgTitles).toContain('Water Tank Cleaning');
    expect(boyUgTitles).toContain('Mess Timings Update');
    expect(boyUgTitles).toContain('Hostel Annual Day');
    expect(boyUgTitles).not.toContain('Future Event');
    expect(boyUgTitles).not.toContain('Already Expired Notice');

    const girlUgList = await request(app).get('/api/notices').set('Authorization', `Bearer ${girlUg.token}`);
    const girlUgTitles = girlUgList.body.data.notices.map((n) => n.title);
    expect(girlUgTitles).not.toContain('Water Tank Cleaning');
    expect(girlUgTitles).not.toContain('Mess Timings Update');
    expect(girlUgTitles).toContain('Hostel Annual Day');

    const unreadBefore = await request(app)
      .get('/api/notices/unread-count')
      .set('Authorization', `Bearer ${boyUg.token}`);
    expect(unreadBefore.body.data.unreadCount).toBe(3);

    // Mark 1 read -> Boy UG unread drops to 2, Girl UG unaffected
    const readRes = await request(app)
      .post(`/api/notices/${boysNoticeId}/read`)
      .set('Authorization', `Bearer ${boyUg.token}`);
    expect(readRes.status).toBe(200);

    const unreadAfter = await request(app)
      .get('/api/notices/unread-count')
      .set('Authorization', `Bearer ${boyUg.token}`);
    expect(unreadAfter.body.data.unreadCount).toBe(2);

    const girlUnread = await request(app)
      .get('/api/notices/unread-count')
      .set('Authorization', `Bearer ${girlUg.token}`);
    expect(girlUnread.body.data.unreadCount).toBe(1);

    // Edit & Delete audit logging
    const editRes = await request(app)
      .patch(`/api/notices/${boysNoticeId}`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`)
      .send({ title: 'Water Tank Cleaning Updated' });
    expect(editRes.status).toBe(200);

    const delRes = await request(app)
      .delete(`/api/notices/${boysNoticeId}`)
      .set('Authorization', `Bearer ${wardenBoysUg.token}`);
    expect(delRes.status).toBe(200);

    const audits = await AuditLog.find({ targetModel: 'Notice', targetId: boysNoticeId });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['NOTICE_CREATED', 'NOTICE_UPDATED', 'NOTICE_DELETED'])
    );
  });

  test('Acknowledgement list role/flag restrictions and urgent notice email batch limits', async () => {
    const admin = await createUser({ name: 'Ack Admin', email: 'ackadmin@college.edu', role: 'admin' });
    const block = await HostelBlock.create({ name: 'Ack-Block', hostelType: 'boys', active: true });
    const blockOther = await HostelBlock.create({ name: 'Other-Block', hostelType: 'girls', active: true });

    const warden = await createUser({ name: 'Warden Ack', email: 'wack@college.edu', role: 'warden' });
    const otherWarden = await createUser({ name: 'Warden Other', email: 'wother@college.edu', role: 'warden' });
    const staffPoster = await createUser({ name: 'Staff Ack', email: 'sack@college.edu', role: 'staff', canPostNotices: true });

    await WardenAssignment.create({ wardenId: warden.user._id, blockIds: [block._id], levels: ['UG'], role: 'primary' });
    await WardenAssignment.create({ wardenId: otherWarden.user._id, blockIds: [blockOther._id], levels: ['UG'], role: 'primary' });

    const s1 = await setupAllocatedStudent({
      adminToken: admin.token,
      block,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'ACK-01',
      email: 'ack1@college.edu',
      name: 'Ack Student 1',
    });
    const s2 = await setupAllocatedStudent({
      adminToken: admin.token,
      block,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'ACK-02',
      email: 'ack2@college.edu',
      name: 'Ack Student 2',
    });
    const s3 = await setupAllocatedStudent({
      adminToken: admin.token,
      block,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'ACK-03',
      email: 'ack3@college.edu',
      name: 'Ack Student 3',
    });

    // 1. Normal notice (requiresAcknowledgement: false) must NOT expose acknowledgement lists
    const normalRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${warden.token}`)
      .send({
        title: 'Normal Notice',
        body: 'Counts only',
        requiresAcknowledgement: false,
        audience: { roles: ['student'], hostelTypes: ['boys'], blockIds: [block._id], levels: ['UG'] },
      });
    expect(normalRes.status).toBe(201);

    const normalAckListAttempt = await request(app)
      .get(`/api/notices/${normalRes.body.data.notice._id}/acknowledgements`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(normalAckListAttempt.status).toBe(403);

    // 2. Requires acknowledgement notice posted by warden
    const ackNoticeRes = await request(app)
      .post('/api/notices')
      .set('Authorization', `Bearer ${warden.token}`)
      .send({
        title: 'Hostel Rules Undertaking',
        body: 'Please confirm you read the hostel rules',
        requiresAcknowledgement: true,
        priority: 'important',
        audience: { roles: ['student'], hostelTypes: ['boys'], blockIds: [block._id], levels: ['UG'] },
      });
    expect(ackNoticeRes.status).toBe(201);
    const ackNoticeId = ackNoticeRes.body.data.notice._id;

    // Student 1 acknowledges (implicitly marks read too)
    const ackAction = await request(app)
      .post(`/api/notices/${ackNoticeId}/acknowledge`)
      .set('Authorization', `Bearer ${s1.token}`);
    expect(ackAction.status).toBe(200);

    // Staff, student, and out-of-scope warden cannot view pending list
    const studViewAck = await request(app)
      .get(`/api/notices/${ackNoticeId}/acknowledgements`)
      .set('Authorization', `Bearer ${s2.token}`);
    expect(studViewAck.status).toBe(403);

    const staffViewAck = await request(app)
      .get(`/api/notices/${ackNoticeId}/acknowledgements`)
      .set('Authorization', `Bearer ${staffPoster.token}`);
    expect(staffViewAck.status).toBe(403);

    const otherWardenAck = await request(app)
      .get(`/api/notices/${ackNoticeId}/acknowledgements`)
      .set('Authorization', `Bearer ${otherWarden.token}`);
    expect(otherWardenAck.status).toBe(403);

    // Posting warden & admin CAN see non-acknowledged students (s2, s3)
    const wardenAckView = await request(app)
      .get(`/api/notices/${ackNoticeId}/acknowledgements`)
      .set('Authorization', `Bearer ${warden.token}`);
    expect(wardenAckView.status).toBe(200);
    expect(wardenAckView.body.data.acknowledgedCount).toBe(1);
    expect(wardenAckView.body.data.pendingCount).toBe(2);
    const pendingRolls = wardenAckView.body.data.pendingStudents.map((st) => st.rollNumber);
    expect(pendingRolls).toContain('ACK-02');
    expect(pendingRolls).toContain('ACK-03');
    expect(pendingRolls).not.toContain('ACK-01');

    // 3. Email batch limits & preview count
    const originalMax = env.MAX_NOTICE_EMAIL_RECIPIENTS;
    try {
      env.MAX_NOTICE_EMAIL_RECIPIENTS = 2;

      const previewRes = await request(app)
        .post('/api/notices/preview-audience')
        .set('Authorization', `Bearer ${warden.token}`)
        .send({
          type: 'urgent',
          audience: { roles: ['student'], hostelTypes: ['boys'], blockIds: [block._id], levels: ['UG'] },
        });
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.data.preview.recipientCount).toBe(3);
      expect(previewRes.body.data.preview.exceedsLimit).toBe(true);

      const blockedUrgent = await request(app)
        .post('/api/notices')
        .set('Authorization', `Bearer ${warden.token}`)
        .send({
          title: 'Urgent Alert',
          body: 'Exceeds limit',
          type: 'urgent',
          priority: 'urgent',
          audience: { roles: ['student'], hostelTypes: ['boys'], blockIds: [block._id], levels: ['UG'] },
        });
      expect(blockedUrgent.status).toBe(400);

      // Raise limit to allow all 3 -> succeeds & sends email
      env.MAX_NOTICE_EMAIL_RECIPIENTS = 5;
      const okUrgent = await request(app)
        .post('/api/notices')
        .set('Authorization', `Bearer ${warden.token}`)
        .send({
          title: 'Urgent Evacuation Drill',
          body: 'Assemble at ground at 5 PM',
          type: 'urgent',
          priority: 'urgent',
          audience: { roles: ['student'], hostelTypes: ['boys'], blockIds: [block._id], levels: ['UG'] },
        });
      expect(okUrgent.status).toBe(201);
      expect(okUrgent.body.data.notice.emailSentCount).toBe(3);
      expect(okUrgent.body.data.notice.emailBatchesCount).toBe(1);
    } finally {
      env.MAX_NOTICE_EMAIL_RECIPIENTS = originalMax;
    }
  });

  test('Mess menu publish, change requires reason & notifies, copy-last-week, diet highlights, ratings anonymity & tomorrow reminders', async () => {
    const admin = await createUser({ name: 'Mess Admin', email: 'messadmin@college.edu', role: 'admin' });
    const boysBlock = await HostelBlock.create({ name: 'Mess-Block-1', hostelType: 'boys', active: true });
    const staff = await createUser({ name: 'Mess Staff', email: 'messstaff@college.edu', role: 'staff' });
    const otherStaff = await createUser({ name: 'Other Staff', email: 'otherstaff@college.edu', role: 'staff' });

    const s1 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'MESS-01',
      email: 'messstud1@college.edu',
      name: 'Hidden Student One',
    });
    const s2 = await setupAllocatedStudent({
      adminToken: admin.token,
      block: boysBlock,
      level: 'UG',
      hostelType: 'boys',
      rollNumber: 'MESS-02',
      email: 'messstud2@college.edu',
      name: 'Hidden Student Two',
    });

    // Admin creates Mess mapped to boysBlock
    const messRes = await request(app)
      .post('/api/mess')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'North Boys Mess',
        hostelTypes: ['boys'],
        blockIds: [boysBlock._id],
        active: true,
      });
    expect(messRes.status).toBe(201);
    const messId = messRes.body.data.mess._id;

    // Assign messId to staff via Admin role endpoint
    const assignStaffRes = await request(app)
      .patch(`/api/admin/users/${staff.user._id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'staff', messId });
    expect(assignStaffRes.status).toBe(200);
    expect(String(assignStaffRes.body.data.user.messId)).toBe(String(messId));

    const yesterdayDate = getIstDateKey(-1);
    const todayDate = getIstDateKey(0);
    const lastWeekTodayDate = getIstDateKey(-7);
    const nextDate = getIstDateKey(1);

    // Other staff without messId cannot edit
    const unauthMenu = await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${otherStaff.token}`)
      .send({
        messId,
        date: todayDate,
        meals: { breakfast: [{ itemName: 'Idli', diet: 'veg' }], lunch: [], snacks: [], dinner: [] },
      });
    expect(unauthMenu.status).toBe(403);

    // Publish today's menu (no reason required on initial publish)
    const pubToday = await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        messId,
        date: todayDate,
        meals: {
          breakfast: [{ itemName: 'Pongal & Vada', itemNameTa: 'பொங்கல்', diet: 'veg' }],
          lunch: [{ itemName: 'Chicken Curry', diet: 'non_veg' }],
          snacks: [{ itemName: 'Tea & Bajji', diet: 'veg' }],
          dinner: [{ itemName: 'Chapathi', diet: 'veg' }],
        },
      });
    expect(pubToday.status).toBe(200);
    const todayMenuId = pubToday.body.data.menu._id;

    // Updating a published menu WITHOUT a reason must fail (400)
    const noReasonRes = await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        messId,
        date: todayDate,
        meals: {
          breakfast: [{ itemName: 'Pongal & Vada', diet: 'veg' }],
          lunch: [{ itemName: 'Egg Curry', diet: 'egg' }],
          snacks: [{ itemName: 'Tea & Bajji', diet: 'veg' }],
          dinner: [{ itemName: 'Chapathi', diet: 'veg' }],
        },
      });
    expect(noReasonRes.status).toBe(400);

    // Updating WITH a reason succeeds, appends to changes[], and sends Notification to mess students
    const withReasonRes = await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        messId,
        date: todayDate,
        meals: {
          breakfast: [{ itemName: 'Pongal & Vada', diet: 'veg' }],
          lunch: [{ itemName: 'Egg Curry', diet: 'egg' }],
          snacks: [{ itemName: 'Tea & Bajji', diet: 'veg' }],
          dinner: [{ itemName: 'Chapathi', diet: 'veg' }],
        },
        reason: 'Chicken not available, egg curry instead',
      });
    expect(withReasonRes.status).toBe(200);
    expect(withReasonRes.body.data.menu.changes.length).toBe(1);
    expect(withReasonRes.body.data.menu.changes[0].reason).toBe('Chicken not available, egg curry instead');

    const menuChangeNotifs = await Notification.find({
      userId: s1.user._id,
      refType: 'mess_menu',
      refId: todayMenuId,
    });
    expect(menuChangeNotifs.length).toBe(1);

    // Copy last week's menu test: seed menu at today-7 and copy into next week range (today+3 .. today+4)
    await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        messId,
        date: lastWeekTodayDate,
        meals: {
          breakfast: [{ itemName: 'Dosa', diet: 'veg' }],
          lunch: [{ itemName: 'Sambar Rice', diet: 'veg' }],
          snacks: [{ itemName: 'Samosa', diet: 'veg' }],
          dinner: [{ itemName: 'Fried Rice', diet: 'egg' }],
        },
      });

    const copyStart = getIstDateKey(0);
    // Test copying lastWeekTodayDate + 7 -> todayDate with overwrite=false (skips existing todayDate)
    const skipCopyRes = await request(app)
      .post('/api/mess/menus/copy-last-week')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ messId, startDate: copyStart, endDate: copyStart, overwrite: false });
    expect(skipCopyRes.status).toBe(200);
    expect(skipCopyRes.body.data.skippedCount).toBe(1);

    // Seed today-5 and copy to today+2 -> copies cleanly
    const sourceDate = getIstDateKey(-5);
    const targetCopyDate = getIstDateKey(2);
    await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        messId,
        date: sourceDate,
        meals: { breakfast: [{ itemName: 'Puri', diet: 'veg' }], lunch: [], snacks: [], dinner: [] },
      });

    const copyRes = await request(app)
      .post('/api/mess/menus/copy-last-week')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ messId, startDate: targetCopyDate, endDate: targetCopyDate, overwrite: false });
    expect(copyRes.status).toBe(200);
    expect(copyRes.body.data.copiedCount).toBe(1);

    // Publish yesterday's menu so meal time is guaranteed passed for HTTP rating test
    const yestRes = await request(app)
      .put('/api/mess/menus')
      .set('Authorization', `Bearer ${staff.token}`)
      .send({
        messId,
        date: yesterdayDate,
        meals: {
          breakfast: [{ itemName: 'Upma', diet: 'veg' }],
          lunch: [{ itemName: 'Curd Rice', diet: 'veg' }],
          snacks: [{ itemName: 'Sundal', diet: 'veg' }],
          dinner: [{ itemName: 'Parotta', diet: 'veg' }],
        },
      });
    expect(yestRes.status).toBe(200);
    const yestMenuId = yestRes.body.data.menu._id;

    // Time gate check: trying to rate today's breakfast BEFORE 07:00 IST fails
    const freshS1 = await User.findById(s1.user._id);
    const earlyMorningUtc = new Date(`${todayDate}T01:00:00.000Z`); // 06:30 IST
    await expect(
      messService.rateMeal({
        user: freshS1,
        menuId: todayMenuId,
        meal: 'breakfast',
        rating: 'good',
        comment: 'Too early',
        now: earlyMorningUtc,
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    // Student updates dietPreference via profile and fetches menus
    const profRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${s1.token}`)
      .send({ name: s1.user.name, dietPreference: 'veg' });
    expect(profRes.status).toBe(200);

    const studentMenusRes = await request(app)
      .get('/api/mess/student/menus')
      .set('Authorization', `Bearer ${s1.token}`);
    expect(studentMenusRes.status).toBe(200);
    expect(studentMenusRes.body.data.dietPreference).toBe('veg');
    expect(studentMenusRes.body.data.todayMenu.meals.lunch[0].itemName).toBe('Egg Curry');
    expect(studentMenusRes.body.data.weekMenus.some((m) => m.date === targetCopyDate)).toBe(true);

    // Student 1 and Student 2 rate yesterday's lunch; duplicate rating fails with 409
    const r1 = await request(app)
      .post(`/api/mess/menus/${yestMenuId}/rate`)
      .set('Authorization', `Bearer ${s1.token}`)
      .send({ meal: 'lunch', rating: 'good', comment: 'Fresh curd rice' });
    expect(r1.status).toBe(201);

    const dupR1 = await request(app)
      .post(`/api/mess/menus/${yestMenuId}/rate`)
      .set('Authorization', `Bearer ${s1.token}`)
      .send({ meal: 'lunch', rating: 'poor', comment: 'Duplicate' });
    expect(dupR1.status).toBe(409);

    const r2 = await request(app)
      .post(`/api/mess/menus/${yestMenuId}/rate`)
      .set('Authorization', `Bearer ${s2.token}`)
      .send({ meal: 'lunch', rating: 'ok', comment: 'Could use more pickle' });
    expect(r2.status).toBe(201);

    // Staff views ratings: aggregates + comments WITHOUT student names/rollNumbers/emails
    const ratingsRes = await request(app)
      .get(`/api/mess/menus/${yestMenuId}/ratings`)
      .set('Authorization', `Bearer ${staff.token}`);
    expect(ratingsRes.status).toBe(200);
    expect(ratingsRes.body.data.summary.lunch).toEqual({
      good: 1,
      ok: 1,
      poor: 0,
      total: 2,
    });
    const lunchComments = ratingsRes.body.data.comments.filter((c) => c.meal === 'lunch');
    expect(lunchComments.length).toBe(2);
    const serialized = JSON.stringify(ratingsRes.body.data);
    expect(serialized).not.toContain('Hidden Student');
    expect(serialized).not.toContain('MESS-01');
    expect(serialized).not.toContain('messstud1');
    expect(serialized).not.toContain(String(s1.user._id));

    // Tomorrow-menu reminder (tomorrowDate = nextDate has NO published menu)
    // Calling at 19:00 IST (after default hour 18) creates exactly 1 Notification for staff, idempotently
    const afterReminderUtc = new Date(`${todayDate}T13:30:00.000Z`); // 19:00 IST
    const sent1 = await runMessReminderJob(afterReminderUtc);
    expect(sent1).toBe(1);
    const sent2 = await messService.checkTomorrowMenuReminders({ messId, now: afterReminderUtc, reminderHour: 18 });
    expect(sent2).toBe(0);

    const staffReminders = await Notification.find({
      userId: staff.user._id,
      refType: 'mess_reminder',
      refId: messId,
    });
    expect(staffReminders.length).toBe(1);
    expect(staffReminders[0].title).toContain(nextDate);
  });
});
