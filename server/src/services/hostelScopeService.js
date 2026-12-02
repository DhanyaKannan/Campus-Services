const ApiError = require('../utils/ApiError');
const { HostelBlock } = require('../models/HostelBlock');
const { HostelAllocation } = require('../models/HostelAllocation');
const { WardenAssignment } = require('../models/WardenAssignment');
const { User } = require('../models/User');

/**
 * Checks whether a warden assignment is currently on leave at `now`.
 */
function isAssignmentOnLeave(assignment, now = new Date()) {
  if (!assignment || !assignment.onLeaveFrom || !assignment.onLeaveTo) {
    return false;
  }
  const from = new Date(assignment.onLeaveFrom).getTime();
  const to = new Date(assignment.onLeaveTo).getTime();
  const current = now.getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return false;
  return from <= current && current <= to;
}

/**
 * Shared warden scope helper.
 * Returns the exact allowed (block, level) pairs for a warden (including active leave delegations
 * from peer wardens) plus prebuilt Mongoose filters for complaints, students, and allocations.
 * Boys and girls hostels, and UG and PG levels, never mix.
 */
async function getWardenScope(wardenId, now = new Date()) {
  const [ownAssignments, delegatedAssignments, wardenUser] = await Promise.all([
    WardenAssignment.find({ wardenId }).populate('blockIds').lean(),
    WardenAssignment.find({
      delegateToId: wardenId,
      onLeaveFrom: { $lte: now },
      onLeaveTo: { $gte: now },
    })
      .populate('blockIds')
      .populate('wardenId', 'name email')
      .lean(),
    User.findById(wardenId).select('role hostelBlocks').lean(),
  ]);

  const pairMap = new Map();
  const blockMap = new Map();
  const levelSet = new Set();
  const hostelTypeSet = new Set();

  function addAssignmentPairs(assignment, delegated) {
    const blocks = (assignment.blockIds || []).filter(
      (b) => b && typeof b === 'object' && b.active !== false && !b.deletedAt
    );
    const levels = assignment.levels || [];
    for (const block of blocks) {
      blockMap.set(String(block._id), block);
      hostelTypeSet.add(block.hostelType);
      for (const level of levels) {
        levelSet.add(level);
        const key = `${String(block._id)}:${level}`;
        if (!pairMap.has(key)) {
          pairMap.set(key, {
            blockId: block._id,
            blockName: block.name,
            hostelType: block.hostelType,
            level,
            role: assignment.role,
            delegated,
            fromWardenId: delegated ? assignment.wardenId?._id || assignment.wardenId : null,
            fromWardenName: delegated ? assignment.wardenId?.name || '' : '',
            assignmentId: assignment._id,
          });
        }
      }
    }
  }

  for (const assignment of ownAssignments) {
    addAssignmentPairs(assignment, false);
  }
  for (const assignment of delegatedAssignments) {
    addAssignmentPairs(assignment, true);
  }

  const pairs = Array.from(pairMap.values());

  // Legacy fallback only when no H1 HostelBlock or WardenAssignment structure exists in DB
  let isLegacyFallback = false;
  if (pairs.length === 0 && wardenUser && (wardenUser.hostelBlocks || []).length > 0) {
    const [hasAnyAssignment, hasAnyBlock] = await Promise.all([
      WardenAssignment.exists({}),
      HostelBlock.exists({}),
    ]);
    if (!hasAnyAssignment && !hasAnyBlock) {
      isLegacyFallback = true;
    }
  }

  if (isLegacyFallback) {
    const legacyBlocks = wardenUser.hostelBlocks || [];
    return {
      pairs: [],
      blockIds: [],
      blockNames: legacyBlocks,
      levels: [],
      hostelTypes: [],
      isLegacyFallback: true,
      ownAssignments,
      delegatedAssignments,
      complaintFilter: { hostelBlock: { $in: legacyBlocks } },
      studentFilter: { role: 'student', hostelBlock: { $in: legacyBlocks } },
      allocationFilter: { _id: { $in: [] } },
    };
  }

  if (pairs.length === 0) {
    const emptyFilter = { _id: { $in: [] } };
    return {
      pairs: [],
      blockIds: [],
      blockNames: [],
      levels: [],
      hostelTypes: [],
      isLegacyFallback: false,
      ownAssignments,
      delegatedAssignments,
      complaintFilter: emptyFilter,
      studentFilter: emptyFilter,
      allocationFilter: emptyFilter,
    };
  }

  const complaintFilter = {
    $or: pairs.map((p) => ({
      $and: [
        { $or: [{ blockId: p.blockId }, { hostelBlock: p.blockName }] },
        { level: p.level },
        { hostelType: p.hostelType },
      ],
    })),
  };

  const studentFilter = {
    role: 'student',
    allocationStatus: 'linked',
    $or: pairs.map((p) => ({
      blockId: p.blockId,
      level: p.level,
      hostelType: p.hostelType,
    })),
  };

  const allocationFilter = {
    active: true,
    $or: pairs.map((p) => ({
      blockId: p.blockId,
      level: p.level,
      hostelType: p.hostelType,
    })),
  };

  const uniqueBlocks = Array.from(blockMap.values());

  return {
    pairs,
    blockIds: uniqueBlocks.map((b) => b._id),
    blockNames: uniqueBlocks.map((b) => b.name),
    levels: Array.from(levelSet),
    hostelTypes: Array.from(hostelTypeSet),
    isLegacyFallback: false,
    ownAssignments,
    delegatedAssignments,
    complaintFilter,
    studentFilter,
    allocationFilter,
  };
}

/**
 * Checks whether a user (student, warden, or admin) can access a specific complaint or its private files.
 */
async function canUserAccessComplaint(user, complaint, now = new Date()) {
  if (!user || !complaint) return false;
  if (user.role === 'admin') return true;

  if (user.role === 'student') {
    if (user.allocationStatus === 'pending') return false;
    const sid = complaint.studentId?._id || complaint.studentId;
    return String(sid) === String(user._id);
  }

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (scope.isLegacyFallback) {
      return (scope.blockNames || []).includes(complaint.hostelBlock);
    }
    const cBlockId = complaint.blockId?._id || complaint.blockId;
    return scope.pairs.some((p) => {
      const blockMatches = cBlockId
        ? String(cBlockId) === String(p.blockId)
        : complaint.hostelBlock === p.blockName;
      const levelMatches = complaint.level === p.level;
      const typeMatches = !complaint.hostelType || complaint.hostelType === p.hostelType;
      return blockMatches && levelMatches && typeMatches;
    });
  }

  return false;
}

/**
 * Ensures a student has an active hostel allocation before using hostel features.
 * Allows legacy Phase-2 test students only when no HostelBlock structure exists yet.
 */
async function assertStudentHasAllocation(user) {
  if (!user) {
    throw new ApiError(401, 'Authentication required');
  }
  if (user.role !== 'student') {
    return { isLegacy: false, allocation: null, block: null };
  }

  if (user.allocationStatus === 'pending') {
    throw new ApiError(
      403,
      'Your account is pending hostel allocation. Please contact the hostel office or admin to link your allocation.'
    );
  }

  if (user.allocationId) {
    const allocation = await HostelAllocation.findById(user.allocationId).populate('blockId');
    if (
      !allocation ||
      !allocation.active ||
      !allocation.blockId ||
      allocation.blockId.active === false
    ) {
      throw new ApiError(
        403,
        'Your hostel allocation is inactive or unlinked. Please contact the hostel office or admin.'
      );
    }
    return {
      isLegacy: false,
      allocation,
      block: allocation.blockId,
    };
  }

  if (user.allocationStatus === 'legacy' && user.hostelBlock && user.hostelBlock.trim()) {
    const hasBlocks = await HostelBlock.exists({});
    if (!hasBlocks) {
      return {
        isLegacy: true,
        allocation: null,
        block: null,
        blockName: user.hostelBlock.trim(),
      };
    }
  }

  throw new ApiError(
    403,
    'Your account is pending hostel allocation. Please contact the hostel office or admin to link your allocation.'
  );
}

async function resolveActiveOwnerFromAssignment(assignment, now = new Date()) {
  if (!assignment) return null;
  const primaryWarden = await User.findOne({
    _id: assignment.wardenId,
    role: 'warden',
    isActive: true,
  })
    .select('_id name')
    .lean();

  if (!primaryWarden) return null;

  if (isAssignmentOnLeave(assignment, now)) {
    if (assignment.delegateToId) {
      const delegate = await User.findOne({
        _id: assignment.delegateToId,
        role: 'warden',
        isActive: true,
      })
        .select('_id name')
        .lean();
      if (delegate) {
        return { ownerId: delegate._id, isDelegated: true, onLeave: true };
      }
    }
    return { ownerId: null, isDelegated: false, onLeave: true };
  }

  return { ownerId: primaryWarden._id, isDelegated: false, onLeave: false };
}

async function findFallbackAdminId() {
  const admin = await User.findOne({ role: 'admin', isActive: true })
    .sort({ createdAt: 1 })
    .select('_id')
    .lean();
  return admin?._id || null;
}

/**
 * Resolves initial complaint owner for a (blockId, level) pair:
 * primary warden -> (if on leave) delegate -> backup -> admin.
 */
async function resolveComplaintOwner({ blockId, level, now = new Date() }) {
  if (!blockId || !level) {
    const adminId = await findFallbackAdminId();
    return { ownerId: adminId, escalationLevel: 2 };
  }

  const assignments = await WardenAssignment.find({
    blockIds: blockId,
    levels: level,
  })
    .sort({ createdAt: 1 })
    .lean();

  const primary = assignments.find((a) => a.role === 'primary');
  const backup = assignments.find((a) => a.role === 'backup');

  if (primary) {
    const resolved = await resolveActiveOwnerFromAssignment(primary, now);
    if (resolved && resolved.ownerId) {
      return { ownerId: resolved.ownerId, escalationLevel: 0 };
    }
  }

  if (backup) {
    const resolvedBackup = await resolveActiveOwnerFromAssignment(backup, now);
    if (resolvedBackup && resolvedBackup.ownerId) {
      return { ownerId: resolvedBackup.ownerId, escalationLevel: 1 };
    }
  }

  const adminId = await findFallbackAdminId();
  return { ownerId: adminId, escalationLevel: 2 };
}

/**
 * Resolves the target owner when a complaint escalates to backup (level 1) or admin (level 2).
 */
async function resolveEscalationTarget({ blockId, level, targetEscalationLevel, now = new Date() }) {
  if (targetEscalationLevel <= 1 && blockId && level) {
    const backup = await WardenAssignment.findOne({
      blockIds: blockId,
      levels: level,
      role: 'backup',
    })
      .sort({ createdAt: 1 })
      .lean();

    if (backup) {
      const resolvedBackup = await resolveActiveOwnerFromAssignment(backup, now);
      if (resolvedBackup && resolvedBackup.ownerId) {
        return { ownerId: resolvedBackup.ownerId, escalationLevel: 1 };
      }
    }
  }

  const adminId = await findFallbackAdminId();
  return { ownerId: adminId, escalationLevel: 2 };
}

/**
 * Checks whether a user (student, warden, or admin) can access a specific out-pass.
 */
async function canUserAccessOutPass(user, outPass, now = new Date()) {
  if (!user || !outPass) return false;
  if (user.role === 'admin') return true;

  if (user.role === 'student') {
    if (user.allocationStatus === 'pending') return false;
    const sid = outPass.studentId?._id || outPass.studentId;
    return String(sid) === String(user._id);
  }

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (scope.isLegacyFallback) {
      return (scope.blockNames || []).includes(outPass.hostelBlock);
    }
    const oBlockId = outPass.blockId?._id || outPass.blockId;
    return scope.pairs.some((p) => {
      const blockMatches = oBlockId
        ? String(oBlockId) === String(p.blockId)
        : outPass.hostelBlock === p.blockName;
      const levelMatches = outPass.level === p.level;
      const typeMatches = !outPass.hostelType || outPass.hostelType === p.hostelType;
      return blockMatches && levelMatches && typeMatches;
    });
  }

  return false;
}

/**
 * Checks whether a user can view a student's private gate identification photo.
 * Allowed ONLY for: the owning student, admin, security, or a warden covering that student's (block, level).
 */
async function canUserAccessStudentPhoto(viewerUser, targetStudent, now = new Date()) {
  if (!viewerUser || !targetStudent) return false;
  if (viewerUser.role === 'admin' || viewerUser.role === 'security') return true;
  if (String(viewerUser._id) === String(targetStudent._id)) return true;

  if (viewerUser.role === 'warden') {
    const scope = await getWardenScope(viewerUser._id, now);
    if (scope.isLegacyFallback) {
      return (scope.blockNames || []).includes(targetStudent.hostelBlock);
    }
    return scope.pairs.some((p) => {
      const blockMatches = targetStudent.blockId
        ? String(targetStudent.blockId) === String(p.blockId)
        : targetStudent.hostelBlock === p.blockName;
      const levelMatches = targetStudent.level === p.level;
      const typeMatches = !targetStudent.hostelType || targetStudent.hostelType === p.hostelType;
      return blockMatches && levelMatches && typeMatches;
    });
  }

  return false;
}

/**
 * Lazily computes the current approver & escalation level for an out-pass or extension request.
 */
async function resolveOutPassApprover({
  blockId,
  level,
  requestedAt,
  approvalEscalationMinutes = { backupAfter: 10, adminAfter: 30 },
  now = new Date(),
}) {
  const reqTime = requestedAt ? new Date(requestedAt).getTime() : now.getTime();
  const elapsedMinutes = Math.max(0, (now.getTime() - reqTime) / 60000);
  const backupAfter = approvalEscalationMinutes.backupAfter ?? 10;
  const adminAfter = approvalEscalationMinutes.adminAfter ?? 30;

  const assignments = blockId && level
    ? await WardenAssignment.find({ blockIds: blockId, levels: level }).sort({ createdAt: 1 }).lean()
    : [];
  const primary = assignments.find((a) => a.role === 'primary');
  const backup = assignments.find((a) => a.role === 'backup');

  const primaryResolved = primary ? await resolveActiveOwnerFromAssignment(primary, now) : null;
  const backupResolved = backup ? await resolveActiveOwnerFromAssignment(backup, now) : null;
  const adminId = await findFallbackAdminId();

  if (elapsedMinutes >= adminAfter) {
    return {
      approverId: adminId,
      escalationLevel: 2,
      primaryActiveOwnerId: primaryResolved?.ownerId || null,
      backupActiveOwnerId: backupResolved?.ownerId || null,
    };
  }

  if (elapsedMinutes >= backupAfter || !primaryResolved?.ownerId) {
    if (backupResolved?.ownerId) {
      return {
        approverId: backupResolved.ownerId,
        escalationLevel: 1,
        primaryActiveOwnerId: primaryResolved?.ownerId || null,
        backupActiveOwnerId: backupResolved.ownerId,
      };
    }
    return {
      approverId: adminId,
      escalationLevel: 2,
      primaryActiveOwnerId: primaryResolved?.ownerId || null,
      backupActiveOwnerId: null,
    };
  }

  return {
    approverId: primaryResolved.ownerId,
    escalationLevel: 0,
    primaryActiveOwnerId: primaryResolved.ownerId,
    backupActiveOwnerId: backupResolved?.ownerId || null,
  };
}

/**
 * Checks whether a warden or admin can approve/reject an out-pass or extension request at `now`.
 */
async function canWardenDecideOutPass({
  user,
  blockId,
  hostelBlock,
  level,
  hostelType,
  requestedAt,
  approvalEscalationMinutes,
  now = new Date(),
}) {
  if (!user) return { allowed: false, reason: 'Authentication required' };
  if (user.role === 'admin') return { allowed: true };
  if (user.role !== 'warden') {
    return { allowed: false, reason: 'Only wardens in scope or admins can decide out-pass requests' };
  }

  const scope = await getWardenScope(user._id, now);
  const inScope = scope.pairs.some((p) => {
    const blockMatches = blockId
      ? String(blockId) === String(p.blockId)
      : hostelBlock === p.blockName;
    return blockMatches && level === p.level && (!hostelType || hostelType === p.hostelType);
  });

  if (!inScope) {
    return { allowed: false, reason: 'This student is outside your assigned hostel scope' };
  }

  const escalation = await resolveOutPassApprover({
    blockId,
    level,
    requestedAt,
    approvalEscalationMinutes,
    now,
  });

  const userIdStr = String(user._id);
  const isPrimaryOrDelegate =
    escalation.primaryActiveOwnerId && String(escalation.primaryActiveOwnerId) === userIdStr;
  const isBackupOrDelegate =
    escalation.backupActiveOwnerId && String(escalation.backupActiveOwnerId) === userIdStr;

  if (isPrimaryOrDelegate) {
    return { allowed: true, escalation };
  }

  if (isBackupOrDelegate) {
    if (escalation.escalationLevel >= 1) {
      return { allowed: true, escalation };
    }
    return {
      allowed: false,
      reason: 'Backup warden can decide only after escalation window or when primary warden is on leave',
    };
  }

  return { allowed: false, reason: 'You are not the active approver for this request' };
}

module.exports = {
  isAssignmentOnLeave,
  getWardenScope,
  canUserAccessComplaint,
  canUserAccessOutPass,
  canUserAccessStudentPhoto,
  assertStudentHasAllocation,
  resolveComplaintOwner,
  resolveEscalationTarget,
  resolveOutPassApprover,
  canWardenDecideOutPass,
  findFallbackAdminId,
};
