const ApiError = require('../utils/ApiError');
const { User } = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const LoginAttempt = require('../models/LoginAttempt');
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
  const { role, hostelBlock, hostelBlocks } = req.body;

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
  };

  user.role = role;
  if (hostelBlock !== undefined) {
    user.hostelBlock = hostelBlock;
  }
  if (hostelBlocks !== undefined) {
    user.hostelBlocks = hostelBlocks;
  }
  await user.save();

  const after = {
    role: user.role,
    hostelBlock: user.hostelBlock,
    hostelBlocks: user.hostelBlocks,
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

module.exports = {
  listUsers,
  changeUserRole,
  changeUserStatus,
  unlockUser,
};
