const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');
const { Notice } = require('../models/Notice');
const { NoticeRead } = require('../models/NoticeRead');
const { NoticeAck } = require('../models/NoticeAck');
const { HostelBlock } = require('../models/HostelBlock');
const { HostelAllocation } = require('../models/HostelAllocation');
const { User } = require('../models/User');
const { recordAuditLog } = require('../utils/audit');
const { parsePagination, buildPaginationMeta } = require('../utils/response');
const { sendUrgentNoticeEmailBatch } = require('../utils/mailer');
const { createNotification } = require('./notificationService');
const { getWardenScope, assertStudentHasAllocation } = require('./hostelScopeService');

const EMAIL_BATCH_SIZE = 25;

async function validatePosterAndNormalizeAudience({ user, audience = {}, now = new Date() }) {
  if (!user) throw new ApiError(401, 'Authentication required');

  const roles =
    Array.isArray(audience.roles) && audience.roles.length > 0
      ? Array.from(new Set(audience.roles))
      : ['student'];
  const hostelTypes = Array.from(new Set(audience.hostelTypes || []));
  const blockIds = Array.from(new Set((audience.blockIds || []).map(String)));
  const levels = Array.from(new Set(audience.levels || []));

  if (user.role === 'admin') {
    if (blockIds.length > 0) {
      const blocks = await HostelBlock.find({ _id: { $in: blockIds }, active: true }).lean();
      if (blocks.length !== blockIds.length) {
        throw new ApiError(400, 'One or more target hostel blocks are invalid or inactive');
      }
      if (hostelTypes.length > 0) {
        for (const b of blocks) {
          if (!hostelTypes.includes(b.hostelType)) {
            throw new ApiError(
              400,
              `Block "${b.name}" (${b.hostelType}) does not match selected hostelTypes`
            );
          }
        }
      }
    }
    return { roles, hostelTypes, blockIds, levels };
  }

  if (user.role === 'staff') {
    if (!user.canPostNotices) {
      throw new ApiError(403, 'Staff notice posting is not enabled for your account');
    }
    if (blockIds.length > 0) {
      const blocks = await HostelBlock.find({ _id: { $in: blockIds }, active: true }).lean();
      if (blocks.length !== blockIds.length) {
        throw new ApiError(400, 'One or more target hostel blocks are invalid or inactive');
      }
    }
    return { roles, hostelTypes, blockIds, levels };
  }

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (!scope.pairs || scope.pairs.length === 0) {
      throw new ApiError(403, 'No hostel scope assigned for posting notices');
    }

    if (roles.some((r) => !['student', 'warden'].includes(r))) {
      throw new ApiError(403, 'Wardens can only target students or wardens within their scope');
    }

    const allowedTypeSet = new Set(scope.hostelTypes);
    const allowedBlockIds = new Set(scope.blockIds.map(String));
    const allowedPairKeys = new Set(scope.pairs.map((p) => `${String(p.blockId)}:${p.level}`));

    const effectiveHostelTypes = hostelTypes.length > 0 ? hostelTypes : scope.hostelTypes;
    for (const ht of effectiveHostelTypes) {
      if (!allowedTypeSet.has(ht)) {
        throw new ApiError(403, `Hostel type "${ht}" is outside your warden scope`);
      }
    }

    const effectiveBlockIds = blockIds.length > 0 ? blockIds : scope.blockIds.map(String);
    for (const bid of effectiveBlockIds) {
      if (!allowedBlockIds.has(String(bid))) {
        throw new ApiError(403, 'Target block is outside your warden scope');
      }
    }

    const effectiveLevels = levels.length > 0 ? levels : scope.levels;
    for (const bid of effectiveBlockIds) {
      const blockPairsForBid = scope.pairs.filter((p) => String(p.blockId) === String(bid));
      const matchingLevels = effectiveLevels.filter((lvl) =>
        allowedPairKeys.has(`${String(bid)}:${lvl}`)
      );
      if (matchingLevels.length === 0 || (levels.length > 0 && matchingLevels.length !== effectiveLevels.length)) {
        throw new ApiError(
          403,
          'Target block and academic level combination is outside your warden scope'
        );
      }
      if (blockPairsForBid.length === 0) {
        throw new ApiError(403, 'Target block is outside your warden scope');
      }
    }

    return {
      roles,
      hostelTypes: effectiveHostelTypes,
      blockIds: effectiveBlockIds,
      levels: effectiveLevels,
    };
  }

  throw new ApiError(403, 'You do not have permission to post notices');
}

/**
 * Resolves all active, email-verified users matching a notice's audience.
 */
async function resolveAudienceUsers(audience = {}) {
  const roles =
    Array.isArray(audience.roles) && audience.roles.length > 0 ? audience.roles : ['student'];
  const hostelTypes = audience.hostelTypes || [];
  const blockIds = (audience.blockIds || []).map(String);
  const levels = audience.levels || [];

  const recipients = new Map();

  if (roles.includes('student')) {
    const allocFilter = {
      active: true,
      userId: { $ne: null },
    };
    if (hostelTypes.length > 0) allocFilter.hostelType = { $in: hostelTypes };
    if (blockIds.length > 0) allocFilter.blockId = { $in: blockIds };
    if (levels.length > 0) allocFilter.level = { $in: levels };

    const allocations = await HostelAllocation.find(allocFilter)
      .populate('userId', 'name email role isActive emailVerified')
      .lean();

    for (const alloc of allocations) {
      const u = alloc.userId;
      if (u && u.isActive && u.emailVerified && u.role === 'student') {
        recipients.set(String(u._id), {
          _id: u._id,
          email: u.email,
          name: u.name,
          role: u.role,
        });
      }
    }
  }

  const nonStudentRoles = roles.filter((r) => r !== 'student');
  if (nonStudentRoles.length > 0) {
    const others = await User.find({
      role: { $in: nonStudentRoles },
      isActive: true,
      emailVerified: true,
    })
      .select('name email role')
      .lean();

    for (const u of others) {
      if (u.role === 'warden' && (blockIds.length > 0 || levels.length > 0 || hostelTypes.length > 0)) {
        const scope = await getWardenScope(u._id);
        const matches = scope.pairs.some((p) => {
          const typeOk = hostelTypes.length === 0 || hostelTypes.includes(p.hostelType);
          const blockOk = blockIds.length === 0 || blockIds.includes(String(p.blockId));
          const levelOk = levels.length === 0 || levels.includes(p.level);
          return typeOk && blockOk && levelOk;
        });
        if (!matches) continue;
      }
      recipients.set(String(u._id), u);
    }
  }

  return Array.from(recipients.values());
}

async function previewNoticeAudience({ user, body }) {
  const normalizedAudience = await validatePosterAndNormalizeAudience({
    user,
    audience: body.audience,
  });
  const recipients = await resolveAudienceUsers(normalizedAudience);
  const filtered = recipients.filter((r) => String(r._id) !== String(user._id));

  return {
    recipientCount: filtered.length,
    maxEmailRecipients: env.MAX_NOTICE_EMAIL_RECIPIENTS,
    exceedsLimit: filtered.length > env.MAX_NOTICE_EMAIL_RECIPIENTS,
  };
}

async function createNotice({ user, body, ip }) {
  const now = new Date();
  const normalizedAudience = await validatePosterAndNormalizeAudience({
    user,
    audience: body.audience,
    now,
  });

  if (body.startsOn && body.endsOn && new Date(body.endsOn) < new Date(body.startsOn)) {
    throw new ApiError(400, 'endsOn must be on or after startsOn');
  }
  if (body.publishAt && body.expiresAt && new Date(body.expiresAt) <= new Date(body.publishAt)) {
    throw new ApiError(400, 'expiresAt must be after publishAt');
  }

  const recipients = await resolveAudienceUsers(normalizedAudience);
  const notifyUsers = recipients.filter((r) => String(r._id) !== String(user._id));

  const isUrgent = body.type === 'urgent' || body.priority === 'urgent';
  let emailSentCount = 0;
  let emailBatchesCount = 0;

  if (isUrgent && body.sendEmail !== false) {
    if (notifyUsers.length > env.MAX_NOTICE_EMAIL_RECIPIENTS) {
      throw new ApiError(
        400,
        `Urgent notice audience (${notifyUsers.length}) exceeds MAX_NOTICE_EMAIL_RECIPIENTS (${env.MAX_NOTICE_EMAIL_RECIPIENTS})`
      );
    }

    const emails = notifyUsers.map((u) => u.email).filter(Boolean);
    for (let i = 0; i < emails.length; i += EMAIL_BATCH_SIZE) {
      const batch = emails.slice(i, i + EMAIL_BATCH_SIZE);
      await sendUrgentNoticeEmailBatch({
        recipients: batch,
        title: body.title,
        body: body.body,
      });
      emailSentCount += batch.length;
      emailBatchesCount += 1;
    }
  }

  const notice = await Notice.create({
    title: body.title,
    body: body.body,
    titleTa: body.titleTa || '',
    bodyTa: body.bodyTa || '',
    type: body.type || 'general',
    audience: normalizedAudience,
    startsOn: body.startsOn || null,
    endsOn: body.endsOn || null,
    priority: body.priority || (body.type === 'urgent' ? 'urgent' : 'normal'),
    pinned: Boolean(body.pinned),
    requiresAcknowledgement: Boolean(body.requiresAcknowledgement),
    publishAt: body.publishAt || now,
    expiresAt: body.expiresAt || null,
    postedBy: user._id,
    emailSentCount,
    emailBatchesCount,
  });

  // Create in-app Notification records for every recipient
  for (const recipient of notifyUsers) {
    await createNotification({
      userId: recipient._id,
      type: 'hostel',
      title: isUrgent ? `[URGENT] ${notice.title}` : notice.title,
      body: notice.body.slice(0, 240),
      refType: 'notice',
      refId: notice._id,
      link: '/notices',
    });
  }

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'NOTICE_CREATED',
    targetModel: 'Notice',
    targetId: notice._id,
    before: null,
    after: {
      title: notice.title,
      type: notice.type,
      priority: notice.priority,
      requiresAcknowledgement: notice.requiresAcknowledgement,
      recipientCount: notifyUsers.length,
      emailSentCount,
    },
    ip,
  });

  return notice;
}

async function buildViewerNoticeFilter(user, now = new Date()) {
  if (user.role === 'security') {
    throw new ApiError(403, 'Security users do not have access to hostel notices');
  }

  const activeWindow = {
    publishAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  };

  if (user.role === 'student') {
    const { isLegacy, allocation } = await assertStudentHasAllocation(user);
    if (isLegacy || !allocation) {
      throw new ApiError(403, 'Active hostel allocation required to view hostel notices');
    }

    return {
      $and: [
        activeWindow,
        {
          $or: [
            { 'audience.roles': { $size: 0 } },
            { 'audience.roles': 'student' },
          ],
        },
        {
          $or: [
            { 'audience.hostelTypes': { $size: 0 } },
            { 'audience.hostelTypes': allocation.hostelType },
          ],
        },
        {
          $or: [
            { 'audience.blockIds': { $size: 0 } },
            { 'audience.blockIds': allocation.blockId._id || allocation.blockId },
          ],
        },
        {
          $or: [
            { 'audience.levels': { $size: 0 } },
            { 'audience.levels': allocation.level },
          ],
        },
      ],
    };
  }

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    const scopeConditions = [];
    if (scope.blockIds.length > 0) {
      scopeConditions.push({
        $or: [
          { 'audience.blockIds': { $size: 0 } },
          { 'audience.blockIds': { $in: scope.blockIds } },
        ],
      });
    }
    if (scope.levels.length > 0) {
      scopeConditions.push({
        $or: [
          { 'audience.levels': { $size: 0 } },
          { 'audience.levels': { $in: scope.levels } },
        ],
      });
    }

    return {
      $and: [
        activeWindow,
        {
          $or: [
            { postedBy: user._id },
            {
              $and: [
                {
                  $or: [
                    { 'audience.roles': { $size: 0 } },
                    { 'audience.roles': 'warden' },
                  ],
                },
                ...scopeConditions,
              ],
            },
          ],
        },
      ],
    };
  }

  if (user.role === 'staff') {
    return {
      $and: [
        activeWindow,
        {
          $or: [
            { postedBy: user._id },
            { 'audience.roles': { $size: 0 } },
            { 'audience.roles': 'staff' },
          ],
        },
      ],
    };
  }

  // admin sees all active (or manage endpoint for scheduled/expired)
  return activeWindow;
}

async function enrichNoticesForUser(notices, user) {
  if (!notices || notices.length === 0) return [];
  const noticeIds = notices.map((n) => n._id);

  const [reads, acks, readCountsAgg, ackCountsAgg] = await Promise.all([
    NoticeRead.find({ noticeId: { $in: noticeIds }, userId: user._id }).lean(),
    NoticeAck.find({ noticeId: { $in: noticeIds }, userId: user._id }).lean(),
    NoticeRead.aggregate([
      { $match: { noticeId: { $in: noticeIds } } },
      { $group: { _id: '$noticeId', count: { $sum: 1 } } },
    ]),
    NoticeAck.aggregate([
      { $match: { noticeId: { $in: noticeIds } } },
      { $group: { _id: '$noticeId', count: { $sum: 1 } } },
    ]),
  ]);

  const readMap = new Map(reads.map((r) => [String(r.noticeId), r.readAt]));
  const ackMap = new Map(acks.map((a) => [String(a.noticeId), a.acknowledgedAt]));
  const readCountMap = new Map(readCountsAgg.map((r) => [String(r._id), r.count]));
  const ackCountMap = new Map(ackCountsAgg.map((a) => [String(a._id), a.count]));

  const isPosterRole = ['admin', 'warden', 'staff'].includes(user.role);

  return notices.map((doc) => {
    const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    const idStr = String(obj._id);
    obj.isRead = readMap.has(idStr);
    obj.readAt = readMap.get(idStr) || null;
    obj.isAcknowledged = ackMap.has(idStr);
    obj.acknowledgedAt = ackMap.get(idStr) || null;

    if (
      user.role === 'admin' ||
      (isPosterRole && String(obj.postedBy?._id || obj.postedBy) === String(user._id))
    ) {
      obj.readCount = readCountMap.get(idStr) || 0;
      obj.ackCount = ackCountMap.get(idStr) || 0;
    }
    return obj;
  });
}

async function listNotices({ user, query = {} }) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20 });
  const now = new Date();
  const baseFilter = await buildViewerNoticeFilter(user, now);

  const andConditions = [baseFilter];
  if (query.type) andConditions.push({ type: query.type });
  if (query.priority) andConditions.push({ priority: query.priority });

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

  const [rows, total] = await Promise.all([
    Notice.find(filter)
      .populate('postedBy', 'name role')
      .populate('audience.blockIds', 'name hostelType')
      .sort({ pinned: -1, publishAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Notice.countDocuments(filter),
  ]);

  const notices = await enrichNoticesForUser(rows, user);
  return {
    notices,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function listManageNotices({ user, query = {} }) {
  if (!['admin', 'warden', 'staff'].includes(user.role)) {
    throw new ApiError(403, 'Not authorized');
  }
  if (user.role === 'staff' && !user.canPostNotices) {
    throw new ApiError(403, 'Staff notice posting is not enabled');
  }

  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20 });
  const filter = user.role === 'admin' ? {} : { postedBy: user._id };
  if (query.type) filter.type = query.type;

  const [rows, total] = await Promise.all([
    Notice.find(filter)
      .populate('postedBy', 'name role')
      .populate('audience.blockIds', 'name hostelType')
      .sort({ pinned: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Notice.countDocuments(filter),
  ]);

  const notices = await enrichNoticesForUser(rows, user);
  return {
    notices,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getNoticeHighlights({ user }) {
  const now = new Date();
  const baseFilter = await buildViewerNoticeFilter(user, now);

  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);

  const [bannerRows, eventRows] = await Promise.all([
    Notice.find({
      $and: [baseFilter, { priority: { $in: ['important', 'urgent'] } }],
    })
      .populate('postedBy', 'name role')
      .sort({ pinned: -1, priority: -1, publishAt: -1 })
      .limit(5),
    Notice.find({
      $and: [
        baseFilter,
        { type: { $in: ['holiday', 'event'] } },
        {
          $or: [
            { endsOn: { $gte: todayStart } },
            { endsOn: null, startsOn: { $gte: todayStart } },
          ],
        },
      ],
    })
      .populate('postedBy', 'name role')
      .sort({ startsOn: 1, publishAt: -1 })
      .limit(6),
  ]);

  const [banners, upcomingEvents] = await Promise.all([
    enrichNoticesForUser(bannerRows, user),
    enrichNoticesForUser(eventRows, user),
  ]);

  return { banners, upcomingEvents };
}

async function getUnreadNoticeCount({ user }) {
  const now = new Date();
  const baseFilter = await buildViewerNoticeFilter(user, now);
  const matchingNotices = await Notice.find(baseFilter).select('_id').lean();
  if (matchingNotices.length === 0) {
    return { unreadCount: 0 };
  }
  const ids = matchingNotices.map((n) => n._id);
  const readCount = await NoticeRead.countDocuments({
    noticeId: { $in: ids },
    userId: user._id,
  });
  return { unreadCount: Math.max(0, ids.length - readCount) };
}

async function assertViewerCanAccessNotice(user, notice, now = new Date()) {
  if (!notice) throw new ApiError(404, 'Notice not found');
  if (user.role === 'admin') return;
  if (String(notice.postedBy) === String(user._id)) return;

  const baseFilter = await buildViewerNoticeFilter(user, now);
  const visible = await Notice.exists({ $and: [{ _id: notice._id }, baseFilter] });
  if (!visible) {
    throw new ApiError(403, 'You do not have access to this notice');
  }
}

async function markNoticeRead({ user, noticeId }) {
  const notice = await Notice.findById(noticeId);
  await assertViewerCanAccessNotice(user, notice);

  const readDoc = await NoticeRead.findOneAndUpdate(
    { noticeId: notice._id, userId: user._id },
    { $setOnInsert: { noticeId: notice._id, userId: user._id, readAt: new Date() } },
    { upsert: true, new: true }
  );
  return readDoc;
}

async function acknowledgeNotice({ user, noticeId }) {
  const notice = await Notice.findById(noticeId);
  await assertViewerCanAccessNotice(user, notice);

  if (!notice.requiresAcknowledgement) {
    throw new ApiError(400, 'This notice does not require acknowledgement');
  }

  const now = new Date();
  const [ackDoc] = await Promise.all([
    NoticeAck.findOneAndUpdate(
      { noticeId: notice._id, userId: user._id },
      { $setOnInsert: { noticeId: notice._id, userId: user._id, acknowledgedAt: now } },
      { upsert: true, new: true }
    ),
    NoticeRead.findOneAndUpdate(
      { noticeId: notice._id, userId: user._id },
      { $setOnInsert: { noticeId: notice._id, userId: user._id, readAt: now } },
      { upsert: true, new: true }
    ),
  ]);

  return ackDoc;
}

async function getNoticeAcknowledgements({ user, noticeId }) {
  const notice = await Notice.findById(noticeId);
  if (!notice) {
    throw new ApiError(404, 'Notice not found');
  }

  if (!notice.requiresAcknowledgement) {
    throw new ApiError(
      403,
      'Detailed acknowledgement lists are only available for notices requiring acknowledgement'
    );
  }

  if (user.role === 'admin') {
    // allowed
  } else if (user.role === 'warden') {
    if (String(notice.postedBy) !== String(user._id)) {
      throw new ApiError(403, 'Only the posting warden or admin can view acknowledgement lists');
    }
  } else {
    throw new ApiError(403, 'Only the posting warden or admin can view acknowledgement lists');
  }

  // Targeted active students
  const allocFilter = {
    active: true,
    userId: { $ne: null },
  };
  if (notice.audience?.hostelTypes?.length) {
    allocFilter.hostelType = { $in: notice.audience.hostelTypes };
  }
  if (notice.audience?.blockIds?.length) {
    allocFilter.blockId = { $in: notice.audience.blockIds };
  }
  if (notice.audience?.levels?.length) {
    allocFilter.level = { $in: notice.audience.levels };
  }

  let allocations = await HostelAllocation.find(allocFilter)
    .populate('blockId', 'name hostelType')
    .populate('userId', 'name email isActive emailVerified')
    .lean();

  // Strictly scope warden's view to their assigned pairs
  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id);
    const pairKeys = new Set(scope.pairs.map((p) => `${String(p.blockId)}:${p.level}`));
    allocations = allocations.filter((a) =>
      pairKeys.has(`${String(a.blockId?._id || a.blockId)}:${a.level}`)
    );
  }

  const targetedStudents = allocations
    .filter((a) => a.userId && a.userId.isActive && a.userId.emailVerified)
    .map((a) => ({
      _id: a.userId._id,
      name: a.userId.name,
      rollNumber: a.rollNumber,
      hostelBlock: a.blockId?.name || '',
      level: a.level,
      roomNumber: a.roomNumber,
    }));

  const acks = await NoticeAck.find({ noticeId: notice._id }).lean();
  const ackMap = new Map(acks.map((a) => [String(a.userId), a.acknowledgedAt]));

  const acknowledgedStudents = [];
  const pendingStudents = [];

  for (const s of targetedStudents) {
    const ackAt = ackMap.get(String(s._id));
    if (ackAt) {
      acknowledgedStudents.push({ ...s, acknowledgedAt: ackAt });
    } else {
      pendingStudents.push(s);
    }
  }

  return {
    noticeId: notice._id,
    totalTargeted: targetedStudents.length,
    acknowledgedCount: acknowledgedStudents.length,
    pendingCount: pendingStudents.length,
    pendingStudents,
    acknowledgedStudents,
  };
}

async function updateNotice({ user, noticeId, body, ip }) {
  const notice = await Notice.findById(noticeId);
  if (!notice) {
    throw new ApiError(404, 'Notice not found');
  }

  if (user.role !== 'admin' && String(notice.postedBy) !== String(user._id)) {
    throw new ApiError(403, 'You can only edit notices you posted');
  }
  if (user.role === 'staff' && !user.canPostNotices) {
    throw new ApiError(403, 'Staff notice posting is not enabled');
  }

  const nextAudience = body.audience
    ? await validatePosterAndNormalizeAudience({ user, audience: body.audience })
    : notice.audience;

  const before = notice.toObject();
  if (body.title !== undefined) notice.title = body.title;
  if (body.body !== undefined) notice.body = body.body;
  if (body.titleTa !== undefined) notice.titleTa = body.titleTa;
  if (body.bodyTa !== undefined) notice.bodyTa = body.bodyTa;
  if (body.type !== undefined) notice.type = body.type;
  if (body.audience !== undefined) notice.audience = nextAudience;
  if (body.startsOn !== undefined) notice.startsOn = body.startsOn;
  if (body.endsOn !== undefined) notice.endsOn = body.endsOn;
  if (body.priority !== undefined) notice.priority = body.priority;
  if (body.pinned !== undefined) notice.pinned = body.pinned;
  if (body.requiresAcknowledgement !== undefined) {
    notice.requiresAcknowledgement = body.requiresAcknowledgement;
  }
  if (body.publishAt !== undefined) notice.publishAt = body.publishAt;
  if (body.expiresAt !== undefined) notice.expiresAt = body.expiresAt;

  await notice.save();

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'NOTICE_UPDATED',
    targetModel: 'Notice',
    targetId: notice._id,
    before,
    after: notice.toObject(),
    ip,
  });

  return notice;
}

async function deleteNotice({ user, noticeId, ip }) {
  const notice = await Notice.findById(noticeId);
  if (!notice) {
    throw new ApiError(404, 'Notice not found');
  }

  if (user.role !== 'admin' && String(notice.postedBy) !== String(user._id)) {
    throw new ApiError(403, 'You can only delete notices you posted');
  }

  const before = notice.toObject();
  await notice.softDelete(user._id);

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'NOTICE_DELETED',
    targetModel: 'Notice',
    targetId: notice._id,
    before,
    after: { deletedAt: notice.deletedAt },
    ip,
  });

  return notice;
}

module.exports = {
  previewNoticeAudience,
  createNotice,
  listNotices,
  listManageNotices,
  getNoticeHighlights,
  getUnreadNoticeCount,
  markNoticeRead,
  acknowledgeNotice,
  getNoticeAcknowledgements,
  updateNotice,
  deleteNotice,
};
