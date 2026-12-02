const ApiError = require('../utils/ApiError');
const { User } = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const LoginAttempt = require('../models/LoginAttempt');
const AuditLog = require('../models/AuditLog');
const { MaintenanceWorker, WORKER_TRADES } = require('../models/MaintenanceWorker');
const { Complaint, UNRESOLVED_STATUSES } = require('../models/Complaint');
const { EventVendor } = require('../models/EventVendor');
const { FreelancerProfile } = require('../models/FreelancerProfile');
const { getFoodRescueAnalytics } = require('../services/foodRescueService');
const { OVERDUE_HOURS, STALE_DAYS } = require('../services/complaintService');
const { recordAuditLog, getClientIp } = require('../utils/audit');
const { sendResponse, parsePagination, buildPaginationMeta, asyncHandler } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');

const listUsers = asyncHandler(async (req, res) => {
  const { role, isActive, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {};
  if (role) filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { hostelBlock: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  const emails = users.map((u) => u.email);
  const activeLocks = await LoginAttempt.find({
    email: { $in: emails },
    lockedUntil: { $gt: new Date() },
  }).lean();

  const lockedEmailSet = new Set(activeLocks.map((l) => l.email));
  const enrichedUsers = users.map((u) => ({
    ...u.toJSON(),
    isLocked: lockedEmailSet.has(u.email),
  }));

  return sendResponse(res, {
    data: { users: enrichedUsers },
    message: 'Users fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

const changeUserRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { role, hostelBlock, hostelBlocks, canPostNotices, messId } = req.body;

  const user = await User.findById(id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  if (user._id.equals(req.user._id) && role !== 'admin') {
    throw new ApiError(400, 'Admins cannot demote their own account');
  }

  const before = {
    role: user.role,
    hostelBlock: user.hostelBlock,
    hostelBlocks: user.hostelBlocks,
    canPostNotices: user.canPostNotices,
    messId: user.messId,
  };

  user.role = role;
  if (hostelBlock !== undefined) {
    user.hostelBlock = hostelBlock;
  }
  if (hostelBlocks !== undefined) {
    user.hostelBlocks = hostelBlocks;
  }
  if (canPostNotices !== undefined) {
    user.canPostNotices = Boolean(canPostNotices);
  }
  if (messId !== undefined) {
    user.messId = messId;
  }
  await user.save();

  const after = {
    role: user.role,
    hostelBlock: user.hostelBlock,
    hostelBlocks: user.hostelBlocks,
    canPostNotices: user.canPostNotices,
    messId: user.messId,
  };

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'USER_ROLE_CHANGED',
    targetModel: 'User',
    targetId: user._id,
    before,
    after,
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { user: user.toJSON() },
    message: 'User role updated',
  });
});

const changeUserStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { isActive } = req.body;

  const user = await User.findById(id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  if (user._id.equals(req.user._id) && !isActive) {
    throw new ApiError(400, 'You cannot deactivate your own account');
  }

  const before = { isActive: user.isActive };
  user.isActive = isActive;
  await user.save();

  if (!isActive) {
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    targetModel: 'User',
    targetId: user._id,
    before,
    after: { isActive: user.isActive },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { user: user.toJSON() },
    message: isActive ? 'User activated' : 'User deactivated',
  });
});

const unlockUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const user = await User.findById(id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const existingLocks = await LoginAttempt.find({ email: user.email }).lean();
  const result = await LoginAttempt.deleteMany({ email: user.email });

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'USER_UNLOCKED',
    targetModel: 'User',
    targetId: user._id,
    before: { lockedRecords: existingLocks.length },
    after: { clearedRecords: result.deletedCount },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { userId: user._id, clearedLocks: result.deletedCount },
    message: 'User login locks cleared',
  });
});

const getAnalytics = asyncHandler(async (_req, res) => {
  const now = new Date();
  const overdueCutoff = new Date(now.getTime() - OVERDUE_HOURS * 60 * 60 * 1000);
  const staleCutoff = new Date(now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000);

  const [
    complaintTotal,
    complaintOpen,
    complaintInProgress,
    complaintResolved,
    complaintOverdue,
    complaintStale,
    resolutionAvgAgg,
    foodRescue,
    pendingWorkers,
    pendingVendors,
    pendingFreelancers,
    tradeAgg,
  ] = await Promise.all([
    Complaint.countDocuments({}),
    Complaint.countDocuments({ status: { $in: ['open', 'reopened'] } }),
    Complaint.countDocuments({ status: { $in: ['assigned', 'in_progress'] } }),
    Complaint.countDocuments({ status: { $in: ['resolved', 'closed'] } }),
    Complaint.countDocuments({
      status: { $in: UNRESOLVED_STATUSES },
      $or: [{ createdAt: { $lte: overdueCutoff } }, { resolveDueAt: { $lte: now } }],
    }),
    Complaint.countDocuments({
      status: { $in: UNRESOLVED_STATUSES },
      $or: [{ isStale: true }, { createdAt: { $lte: staleCutoff } }],
    }),
    Complaint.aggregate([
      { $match: { resolvedAt: { $ne: null } } },
      {
        $group: {
          _id: null,
          avgMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } },
        },
      },
    ]),
    getFoodRescueAnalytics(),
    MaintenanceWorker.countDocuments({ isVerified: false }),
    EventVendor.countDocuments({ isVerified: false }),
    FreelancerProfile.countDocuments({ isVerified: false, isSuspended: false }),
    MaintenanceWorker.aggregate([
      { $group: { _id: '$trade', count: { $sum: 1 } } },
    ]),
  ]);

  const avgMs = resolutionAvgAgg[0]?.avgMs || 0;
  const averageResolutionHours = avgMs > 0 ? Number((avgMs / (1000 * 60 * 60)).toFixed(2)) : 0;

  const tradeCountMap = new Map(tradeAgg.map((t) => [t._id, t.count]));
  const countsPerTrade = WORKER_TRADES.reduce((acc, trade) => {
    acc[trade] = tradeCountMap.get(trade) || 0;
    return acc;
  }, {});

  return sendResponse(res, {
    data: {
      analytics: {
        complaints: {
          total: complaintTotal,
          open: complaintOpen,
          inProgress: complaintInProgress,
          resolved: complaintResolved,
          overdue: complaintOverdue,
          stale: complaintStale,
          averageResolutionHours,
        },
        foodRescue,
        pendingVerifications: {
          workers: pendingWorkers,
          vendors: pendingVendors,
          freelancers: pendingFreelancers,
        },
        countsPerTrade,
      },
    },
    message: 'Admin analytics fetched',
  });
});

const listAuditLogs = asyncHandler(async (req, res) => {
  const { action, targetModel, actorRole, actorId, from, to } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {};
  if (action) filter.action = new RegExp(escapeRegex(action), 'i');
  if (targetModel) filter.targetModel = new RegExp(escapeRegex(targetModel), 'i');
  if (actorRole) filter.actorRole = actorRole;
  if (actorId) filter.actorId = actorId;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return sendResponse(res, {
    data: { logs },
    message: 'Audit logs fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

module.exports = {
  listUsers,
  changeUserRole,
  changeUserStatus,
  unlockUser,
  getAnalytics,
  listAuditLogs,
};
