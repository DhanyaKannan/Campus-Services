const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const { Complaint, UNRESOLVED_STATUSES } = require('../models/Complaint');
const { MaintenanceWorker } = require('../models/MaintenanceWorker');
const { User } = require('../models/User');
const { getHostelSettings } = require('../models/HostelSettings');
const FileRecord = require('../models/FileRecord');
const { sanitizeAndEncodeImage } = require('../middleware/upload');
const { getStorageDriver } = require('../storage');
const { recordAuditLog } = require('../utils/audit');
const { parsePagination, buildPaginationMeta } = require('../utils/response');
const { createNotification } = require('./notificationService');
const {
  getWardenScope,
  canUserAccessComplaint,
  assertStudentHasAllocation,
  resolveComplaintOwner,
  resolveEscalationTarget,
} = require('./hostelScopeService');

const OVERDUE_HOURS = 72;
const OVERDUE_MS = OVERDUE_HOURS * 60 * 60 * 1000;
const STALE_DAYS = 7;
const STALE_MS = STALE_DAYS * 24 * 60 * 60 * 1000;
const AUTO_CLOSE_DAYS = 3;
const AUTO_CLOSE_MS = AUTO_CLOSE_DAYS * 24 * 60 * 60 * 1000;
const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const ALLOWED_TRANSITIONS = {
  open: ['assigned', 'in_progress'],
  assigned: ['in_progress', 'resolved'],
  in_progress: ['resolved'],
  reopened: ['assigned', 'in_progress', 'resolved'],
  resolved: [],
  closed: [],
};

function getOverdueCutoff(now = new Date()) {
  return new Date(now.getTime() - OVERDUE_MS);
}

function getStaleCutoff(now = new Date()) {
  return new Date(now.getTime() - STALE_MS);
}

function getAutoCloseCutoff(now = new Date()) {
  return new Date(now.getTime() - AUTO_CLOSE_MS);
}

function isComplaintOverdue(complaint, now = new Date()) {
  if (!UNRESOLVED_STATUSES.includes(complaint.status)) {
    return false;
  }
  if (complaint.resolveDueAt && new Date(complaint.resolveDueAt).getTime() <= now.getTime()) {
    return true;
  }
  return new Date(complaint.createdAt).getTime() <= now.getTime() - OVERDUE_MS;
}

function isComplaintStale(complaint, now = new Date()) {
  if (!UNRESOLVED_STATUSES.includes(complaint.status)) {
    return false;
  }
  return new Date(complaint.createdAt).getTime() <= now.getTime() - STALE_MS;
}

/**
 * Computes lazy escalation, stale flag, SLA status, and 3-day auto-close on read
 * so queries reflect accurate real-time state without depending on cron execution.
 */
async function serializeComplaints(docs, now = new Date()) {
  if (!docs || docs.length === 0) return [];

  const targetCache = new Map();
  const ownerDocCache = new Map();

  async function getCachedEscalationTarget(blockId, level, targetLevel) {
    const key = `${blockId ? String(blockId) : 'none'}:${level || 'none'}:${targetLevel}`;
    if (!targetCache.has(key)) {
      const target = await resolveEscalationTarget({
        blockId,
        level,
        targetEscalationLevel: targetLevel,
        now,
      });
      targetCache.set(key, target);
    }
    return targetCache.get(key);
  }

  async function getOwnerSummary(ownerId) {
    if (!ownerId) return null;
    const key = String(ownerId);
    if (!ownerDocCache.has(key)) {
      const u = await User.findById(ownerId).select('name email role').lean();
      ownerDocCache.set(key, u || null);
    }
    return ownerDocCache.get(key);
  }

  const results = [];
  for (const doc of docs) {
    const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };

    // Lazy 3-day auto-close when resolved without student response
    if (
      obj.status === 'resolved' &&
      obj.resolvedAt &&
      now.getTime() - new Date(obj.resolvedAt).getTime() >= AUTO_CLOSE_MS
    ) {
      const autoCloseTime =
        obj.autoCloseAt || new Date(new Date(obj.resolvedAt).getTime() + AUTO_CLOSE_MS);
      obj.status = 'closed';
      obj.statusHistory = [
        ...(obj.statusHistory || []),
        {
          status: 'closed',
          updatedBy: obj.currentOwnerId || obj.studentId,
          note: 'Auto-closed after 3 days without student confirmation',
          timestamp: autoCloseTime,
        },
      ];
    }

    const unresolved = UNRESOLVED_STATUSES.includes(obj.status);
    let effectiveLevel = obj.escalationLevel || 0;
    let effectiveOwner = obj.currentOwnerId || null;
    let effectiveEscalatedAt = obj.escalatedAt || null;

    if (unresolved) {
      const resolveMissed =
        obj.resolveDueAt && new Date(obj.resolveDueAt).getTime() <= now.getTime();
      const ackMissed =
        !obj.acknowledgedAt &&
        obj.ackDueAt &&
        new Date(obj.ackDueAt).getTime() <= now.getTime();

      if (resolveMissed && effectiveLevel < 2) {
        const target = await getCachedEscalationTarget(obj.blockId?._id || obj.blockId, obj.level, 2);
        effectiveLevel = target.escalationLevel;
        if (target.ownerId) {
          effectiveOwner = await getOwnerSummary(target.ownerId);
        }
        effectiveEscalatedAt = effectiveEscalatedAt || now;
      } else if (ackMissed && effectiveLevel < 1) {
        const target = await getCachedEscalationTarget(obj.blockId?._id || obj.blockId, obj.level, 1);
        effectiveLevel = target.escalationLevel;
        if (target.ownerId) {
          effectiveOwner = await getOwnerSummary(target.ownerId);
        }
        effectiveEscalatedAt = effectiveEscalatedAt || now;
      }
    }

    obj.escalationLevel = effectiveLevel;
    obj.currentOwnerId = effectiveOwner;
    obj.escalatedAt = effectiveEscalatedAt;

    obj.ackOverdue = Boolean(
      unresolved &&
        !obj.acknowledgedAt &&
        obj.ackDueAt &&
        new Date(obj.ackDueAt).getTime() <= now.getTime()
    );
    obj.resolveOverdue = Boolean(
      unresolved && obj.resolveDueAt && new Date(obj.resolveDueAt).getTime() <= now.getTime()
    );
    obj.isOverdue = isComplaintOverdue(obj, now);
    obj.isStale = Boolean(obj.isStale) || isComplaintStale(obj, now);

    const lastNudgeMs = obj.lastNudgedAt ? new Date(obj.lastNudgedAt).getTime() : 0;
    const nextNudgeMs = lastNudgeMs ? lastNudgeMs + NUDGE_COOLDOWN_MS : 0;
    obj.canNudge = Boolean(unresolved && (!lastNudgeMs || now.getTime() >= nextNudgeMs));
    obj.nextNudgeAt = nextNudgeMs && now.getTime() < nextNudgeMs ? new Date(nextNudgeMs) : null;

    results.push(obj);
  }

  return results;
}

async function serializeComplaint(doc, now = new Date()) {
  const [serialized] = await serializeComplaints([doc], now);
  return serialized;
}

function buildListFilter({ baseScope, query, now = new Date() }) {
  const andConditions = [];
  if (Object.keys(baseScope).length > 0) {
    andConditions.push(baseScope);
  }

  if (query.status) andConditions.push({ status: query.status });
  if (query.priority) andConditions.push({ priority: query.priority });
  if (query.category) andConditions.push({ category: query.category });
  if (query.block) andConditions.push({ hostelBlock: query.block });

  if (query.overdue !== undefined) {
    const cutoff = getOverdueCutoff(now);
    if (query.overdue) {
      andConditions.push({
        status: { $in: UNRESOLVED_STATUSES },
        $or: [{ createdAt: { $lte: cutoff } }, { resolveDueAt: { $lte: now } }],
      });
    } else {
      andConditions.push({
        $or: [
          { status: { $nin: UNRESOLVED_STATUSES } },
          {
            createdAt: { $gt: cutoff },
            $or: [{ resolveDueAt: null }, { resolveDueAt: { $gt: now } }],
          },
        ],
      });
    }
  }

  if (query.stale !== undefined) {
    const staleCutoff = getStaleCutoff(now);
    if (query.stale) {
      andConditions.push({
        status: { $in: UNRESOLVED_STATUSES },
        $or: [{ isStale: true }, { createdAt: { $lte: staleCutoff } }],
      });
    } else {
      andConditions.push({
        $or: [
          { status: { $nin: UNRESOLVED_STATUSES } },
          { isStale: { $ne: true }, createdAt: { $gt: staleCutoff } },
        ],
      });
    }
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { $and: andConditions };
}

async function createComplaint({ user, body, files = [] }) {
  const allocationCheck = await assertStudentHasAllocation(user);
  let targetBlock = '';
  let targetRoom = '';
  let blockId = null;
  let hostelType = '';
  let level = '';

  if (!allocationCheck.isLegacy && allocationCheck.allocation) {
    const { allocation, block } = allocationCheck;
    targetBlock = block.name;
    blockId = block._id;
    hostelType = allocation.hostelType;
    level = allocation.level;
    targetRoom = allocation.roomNumber;

    if (body.hostelBlock && body.hostelBlock.trim() !== targetBlock) {
      throw new ApiError(403, 'Students can only file complaints for their allocated hostel block');
    }
    if (body.roomNumber && body.roomNumber.trim() !== targetRoom) {
      throw new ApiError(403, 'Students cannot edit or override their allocated room number');
    }
  } else {
    targetBlock = allocationCheck.blockName;
    if (body.hostelBlock && body.hostelBlock.trim() !== targetBlock) {
      throw new ApiError(403, 'Students can only file complaints for their own hostel block');
    }
    targetRoom = (body.roomNumber || '').trim();
    if (!targetRoom) {
      throw new ApiError(400, 'Room number is required');
    }
  }

  // Duplicate detection within 24 hours for unresolved complaint in same block + room + category
  const duplicateSince = new Date(Date.now() - DUPLICATE_WINDOW_MS);
  const existingDuplicate = await Complaint.findOne({
    studentId: user._id,
    hostelBlock: targetBlock,
    roomNumber: targetRoom,
    category: body.category,
    status: { $in: UNRESOLVED_STATUSES },
    createdAt: { $gte: duplicateSince },
  }).select('_id status createdAt');

  if (existingDuplicate && !body.confirmDuplicate) {
    throw new ApiError(
      409,
      'An open complaint for this block, room, and category already exists within 24 hours',
      null,
      { existingComplaintId: existingDuplicate._id }
    );
  }

  const now = new Date();
  const priority = body.priority || 'medium';
  const settings = await getHostelSettings(hostelType || 'boys');
  const slaRule = settings.complaintSla[priority] || settings.complaintSla.medium;
  const ackDueAt = new Date(now.getTime() + slaRule.ackMinutes * 60 * 1000);
  const resolveDueAt = new Date(now.getTime() + slaRule.resolveHours * 60 * 60 * 1000);

  const routing = blockId
    ? await resolveComplaintOwner({ blockId, level, now })
    : { ownerId: null, escalationLevel: 0 };

  const complaintId = new mongoose.Types.ObjectId();
  const driver = getStorageDriver();
  const savedFiles = [];

  try {
    for (const file of files) {
      const processed = await sanitizeAndEncodeImage(file.buffer);
      const storageKey = await driver.saveBuffer({
        fileName: processed.fileName,
        buffer: processed.buffer,
        contentType: processed.mime,
      });

      savedFiles.push({
        fileId: processed.fileId,
        driver: driver.driverName,
        storageKey,
        mime: processed.mime,
        size: processed.size,
      });
    }

    if (savedFiles.length > 0) {
      await FileRecord.insertMany(
        savedFiles.map((f) => ({
          ...f,
          module: 'complaint',
          refId: complaintId,
          uploadedBy: user._id,
        }))
      );
    }

    const complaint = await Complaint.create({
      _id: complaintId,
      studentId: user._id,
      title: body.title,
      category: body.category,
      hostelBlock: targetBlock,
      blockId,
      hostelType,
      level,
      roomNumber: targetRoom,
      priority,
      description: body.description,
      photos: savedFiles.map(({ fileId, mime, size }) => ({ fileId, mime, size })),
      status: 'open',
      ackDueAt,
      resolveDueAt,
      currentOwnerId: routing.ownerId,
      escalationLevel: routing.escalationLevel,
      statusHistory: [
        {
          status: 'open',
          updatedBy: user._id,
          note: 'Complaint filed',
          timestamp: now,
        },
      ],
    });

    if (routing.ownerId) {
      await createNotification({
        userId: routing.ownerId,
        type: 'complaint',
        title: 'New hostel complaint assigned',
        body: `${targetBlock} (Room ${targetRoom}): "${complaint.title}" [${priority.toUpperCase()}]`,
        refType: 'complaint',
        refId: complaint._id,
      });
    }

    return getComplaintDetail({ user, complaintId: complaint._id });
  } catch (err) {
    await Promise.all(savedFiles.map((f) => driver.deleteFile(f.storageKey)));
    await FileRecord.deleteMany({ refId: complaintId }).catch(() => {});
    throw err;
  }
}

async function listMyComplaints({ user, query }) {
  await assertStudentHasAllocation(user);
  const { page, limit, skip } = parsePagination(query);
  const now = new Date();
  const filter = buildListFilter({
    baseScope: { studentId: user._id },
    query,
    now,
  });

  const [rows, total] = await Promise.all([
    Complaint.find(filter)
      .populate('assignedWorkerId', 'name trade phone isVerified averageRating')
      .populate('currentOwnerId', 'name email role')
      .populate('blockId', 'name hostelType')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Complaint.countDocuments(filter),
  ]);

  return {
    complaints: await serializeComplaints(rows, now),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function listQueueComplaints({ user, query }) {
  const { page, limit, skip } = parsePagination(query);
  const now = new Date();

  let baseScope = {};
  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    baseScope = scope.complaintFilter;
  } else if (user.role !== 'admin') {
    throw new ApiError(403, 'You do not have access to hostel complaints');
  }

  const filter = buildListFilter({ baseScope, query, now });

  const [rows, total] = await Promise.all([
    Complaint.find(filter)
      .populate('studentId', 'name email hostelBlock rollNumber level hostelType roomNumber phone')
      .populate('assignedWorkerId', 'name trade phone isVerified averageRating')
      .populate('currentOwnerId', 'name email role')
      .populate('blockId', 'name hostelType')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Complaint.countDocuments(filter),
  ]);

  return {
    complaints: await serializeComplaints(rows, now),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getScopedComplaintOrThrow({ user, complaintId }) {
  if (user.role === 'student') {
    await assertStudentHasAllocation(user);
  }

  const complaint = await Complaint.findById(complaintId)
    .populate('studentId', 'name email hostelBlock rollNumber level hostelType roomNumber phone')
    .populate('assignedWorkerId', 'name trade phone isVerified averageRating completedJobsCount')
    .populate('assignedBy', 'name role')
    .populate('currentOwnerId', 'name email role')
    .populate('acknowledgedBy', 'name role')
    .populate('blockId', 'name hostelType')
    .populate('statusHistory.updatedBy', 'name role');

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  const allowed = await canUserAccessComplaint(user, complaint);
  if (!allowed) {
    throw new ApiError(403, 'You do not have permission to access this complaint');
  }

  return complaint;
}

async function getComplaintDetail({ user, complaintId }) {
  const complaint = await getScopedComplaintOrThrow({ user, complaintId });
  return serializeComplaint(complaint);
}

async function acknowledgeComplaint({ user, complaintId, note, ip }) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (!(await canUserAccessComplaint(user, complaint))) {
    throw new ApiError(403, 'You do not have permission to acknowledge this complaint');
  }
  if (complaint.status === 'resolved' || complaint.status === 'closed') {
    throw new ApiError(400, 'Cannot acknowledge a resolved or closed complaint');
  }
  if (complaint.acknowledgedAt) {
    throw new ApiError(400, 'Complaint is already acknowledged');
  }

  const now = new Date();
  complaint.acknowledgedAt = now;
  complaint.acknowledgedBy = user._id;
  if (!complaint.currentOwnerId) {
    complaint.currentOwnerId = user._id;
  }
  complaint.statusHistory.push({
    status: complaint.status,
    updatedBy: user._id,
    note: note || `Acknowledged by ${user.name}`,
    timestamp: now,
  });
  await complaint.save();

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'COMPLAINT_ACKNOWLEDGED',
    targetModel: 'Complaint',
    targetId: complaint._id,
    before: { acknowledgedAt: null },
    after: { acknowledgedAt: complaint.acknowledgedAt },
    ip,
  });

  await createNotification({
    userId: complaint.studentId,
    type: 'complaint',
    title: 'Complaint acknowledged',
    body: `Your complaint "${complaint.title}" has been acknowledged by ${user.name}.`,
    refType: 'complaint',
    refId: complaint._id,
  });

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function assignWorker({ user, complaintId, workerId, note, ip }) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (!(await canUserAccessComplaint(user, complaint))) {
    throw new ApiError(403, 'You do not have permission to manage this complaint');
  }
  if (complaint.status === 'resolved' || complaint.status === 'closed') {
    throw new ApiError(400, 'Cannot assign a worker to a resolved or closed complaint');
  }

  const worker = await MaintenanceWorker.findById(workerId);
  if (!worker) {
    throw new ApiError(404, 'Maintenance worker not found');
  }
  if (!worker.consentGiven || !worker.isVerified) {
    throw new ApiError(400, 'Assigned worker must be both verified and consent-given');
  }

  const before = {
    status: complaint.status,
    assignedWorkerId: complaint.assignedWorkerId,
  };

  const now = new Date();
  complaint.assignedWorkerId = worker._id;
  complaint.assignedBy = user._id;
  if (!complaint.acknowledgedAt) {
    complaint.acknowledgedAt = now;
    complaint.acknowledgedBy = user._id;
  }
  if (complaint.status === 'open' || complaint.status === 'reopened') {
    complaint.status = 'assigned';
  }
  complaint.statusHistory.push({
    status: complaint.status,
    updatedBy: user._id,
    note: note || `Assigned to ${worker.name} (${worker.trade})`,
    timestamp: now,
  });

  await complaint.save();

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'COMPLAINT_ASSIGNED',
    targetModel: 'Complaint',
    targetId: complaint._id,
    before,
    after: {
      status: complaint.status,
      assignedWorkerId: complaint.assignedWorkerId,
    },
    ip,
  });

  await createNotification({
    userId: complaint.studentId,
    type: 'complaint',
    title: 'Maintenance worker assigned',
    body: `Your complaint "${complaint.title}" was assigned to ${worker.name} (${worker.trade}).`,
    refType: 'complaint',
    refId: complaint._id,
  });

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function updateComplaintStatus({ user, complaintId, status, note, ip }) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (!(await canUserAccessComplaint(user, complaint))) {
    throw new ApiError(403, 'You do not have permission to update this complaint');
  }

  if (complaint.status === status) {
    throw new ApiError(400, `Complaint is already in status "${status}"`);
  }

  const allowedNext = ALLOWED_TRANSITIONS[complaint.status] || [];
  const isAdminDirectClose =
    user.role === 'admin' && status === 'closed' && complaint.status !== 'closed';

  if (!allowedNext.includes(status) && !isAdminDirectClose) {
    if (complaint.status === 'resolved' && status === 'closed') {
      throw new ApiError(
        400,
        'Closing a resolved complaint requires student confirmation (or 3-day auto-close)'
      );
    }
    throw new ApiError(
      400,
      `Invalid status transition from "${complaint.status}" to "${status}"`
    );
  }

  const now = new Date();
  const before = { status: complaint.status };
  complaint.status = status;

  if (!complaint.acknowledgedAt && ['assigned', 'in_progress', 'resolved'].includes(status)) {
    complaint.acknowledgedAt = now;
    complaint.acknowledgedBy = user._id;
  }

  if (status === 'resolved') {
    complaint.resolvedAt = now;
    complaint.autoCloseAt = new Date(now.getTime() + AUTO_CLOSE_MS);
    if (complaint.assignedWorkerId && !complaint.workerJobCounted) {
      await MaintenanceWorker.updateOne(
        { _id: complaint.assignedWorkerId },
        { $inc: { completedJobsCount: 1 } }
      );
      complaint.workerJobCounted = true;
    }
  }

  complaint.statusHistory.push({
    status,
    updatedBy: user._id,
    note: note || '',
    timestamp: now,
  });
  await complaint.save();

  if (user.role === 'admin') {
    await recordAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: isAdminDirectClose ? 'COMPLAINT_ADMIN_OVERRIDE' : 'COMPLAINT_STATUS_UPDATED',
      targetModel: 'Complaint',
      targetId: complaint._id,
      before,
      after: { status: complaint.status, note: note || '' },
      ip,
    });
  }

  await createNotification({
    userId: complaint.studentId,
    type: 'complaint',
    title: `Complaint ${complaint.status.replace(/_/g, ' ')}`,
    body:
      status === 'resolved'
        ? `Your complaint "${complaint.title}" was marked resolved. Please confirm resolution or reopen within 3 days.`
        : `Your complaint "${complaint.title}" status is now ${complaint.status.replace(/_/g, ' ')}.`,
    refType: 'complaint',
    refId: complaint._id,
  });

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function confirmResolution({ user, complaintId, note }) {
  await assertStudentHasAllocation(user);

  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (String(complaint.studentId) !== String(user._id)) {
    throw new ApiError(403, 'Only the filing student can confirm resolution');
  }
  if (complaint.status !== 'resolved') {
    throw new ApiError(400, 'Only resolved complaints can be confirmed by the student');
  }

  const now = new Date();
  if (complaint.resolvedAt && now.getTime() - complaint.resolvedAt.getTime() >= AUTO_CLOSE_MS) {
    const autoCloseTime =
      complaint.autoCloseAt || new Date(complaint.resolvedAt.getTime() + AUTO_CLOSE_MS);
    complaint.status = 'closed';
    complaint.statusHistory.push({
      status: 'closed',
      updatedBy: complaint.currentOwnerId || user._id,
      note: 'Auto-closed after 3 days without student confirmation',
      timestamp: autoCloseTime,
    });
    await complaint.save();
    throw new ApiError(400, 'Confirmation window (3 days) has expired; complaint is now closed');
  }

  complaint.status = 'closed';
  complaint.studentConfirmedAt = now;
  complaint.statusHistory.push({
    status: 'closed',
    updatedBy: user._id,
    note: note || 'Resolution confirmed by student',
    timestamp: now,
  });
  await complaint.save();

  if (complaint.currentOwnerId) {
    await createNotification({
      userId: complaint.currentOwnerId,
      type: 'complaint',
      title: 'Complaint resolution confirmed',
      body: `Student confirmed resolution for "${complaint.title}".`,
      refType: 'complaint',
      refId: complaint._id,
    });
  }

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function nudgeComplaint({ user, complaintId }) {
  await assertStudentHasAllocation(user);

  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (String(complaint.studentId) !== String(user._id)) {
    throw new ApiError(403, 'Only the filing student can nudge this complaint');
  }
  if (!UNRESOLVED_STATUSES.includes(complaint.status)) {
    throw new ApiError(400, 'Only unresolved complaints can be nudged');
  }

  const now = new Date();
  if (
    complaint.lastNudgedAt &&
    now.getTime() - complaint.lastNudgedAt.getTime() < NUDGE_COOLDOWN_MS
  ) {
    throw new ApiError(429, 'You can only nudge once every 24 hours');
  }

  const serialized = await serializeComplaint(complaint, now);
  const ownerId = serialized.currentOwnerId?._id || serialized.currentOwnerId || complaint.currentOwnerId;

  complaint.lastNudgedAt = now;
  complaint.nudgeCount = (complaint.nudgeCount || 0) + 1;
  await complaint.save();

  if (ownerId) {
    await createNotification({
      userId: ownerId,
      type: 'complaint',
      title: 'Student follow-up nudge',
      body: `Student nudged complaint "${complaint.title}" (${complaint.hostelBlock}, Room ${complaint.roomNumber}).`,
      refType: 'complaint',
      refId: complaint._id,
    });
  }

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function reopenComplaint({ user, complaintId, note }) {
  await assertStudentHasAllocation(user);

  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (String(complaint.studentId) !== String(user._id)) {
    throw new ApiError(403, 'Only the filing student can reopen this complaint');
  }
  if (complaint.status !== 'resolved') {
    throw new ApiError(400, 'Only resolved complaints can be reopened');
  }
  if (complaint.reopenCount >= 1) {
    throw new ApiError(400, 'A complaint can only be reopened once');
  }

  const now = new Date();
  if (complaint.resolvedAt && now.getTime() - complaint.resolvedAt.getTime() >= AUTO_CLOSE_MS) {
    if (now.getTime() - complaint.resolvedAt.getTime() > REOPEN_WINDOW_MS) {
      throw new ApiError(400, 'Reopen window has expired');
    }
    const autoCloseTime =
      complaint.autoCloseAt || new Date(complaint.resolvedAt.getTime() + AUTO_CLOSE_MS);
    complaint.status = 'closed';
    complaint.statusHistory.push({
      status: 'closed',
      updatedBy: complaint.currentOwnerId || user._id,
      note: 'Auto-closed after 3 days without student confirmation',
      timestamp: autoCloseTime,
    });
    await complaint.save();
    throw new ApiError(400, 'Confirmation window (3 days) expired and complaint was auto-closed');
  }

  if (!complaint.resolvedAt || now.getTime() - complaint.resolvedAt.getTime() > REOPEN_WINDOW_MS) {
    throw new ApiError(400, 'Reopen window has expired');
  }

  complaint.status = 'reopened';
  complaint.autoCloseAt = null;
  complaint.reopenCount += 1;
  complaint.statusHistory.push({
    status: 'reopened',
    updatedBy: user._id,
    note: note || 'Reopened by student',
    timestamp: now,
  });
  await complaint.save();

  if (complaint.currentOwnerId) {
    await createNotification({
      userId: complaint.currentOwnerId,
      type: 'complaint',
      title: 'Complaint reopened by student',
      body: `Student reopened complaint "${complaint.title}".`,
      refType: 'complaint',
      refId: complaint._id,
    });
  }

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function rateComplaint({ user, complaintId, stars, comment }) {
  await assertStudentHasAllocation(user);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const complaint = await Complaint.findById(complaintId).session(session);
      if (!complaint) {
        throw new ApiError(404, 'Complaint not found');
      }
      if (String(complaint.studentId) !== String(user._id)) {
        throw new ApiError(403, 'Only the filing student can rate this complaint');
      }
      if (complaint.status !== 'resolved' && complaint.status !== 'closed') {
        throw new ApiError(400, 'Only resolved or closed complaints can be rated');
      }
      if (complaint.rating && complaint.rating.stars) {
        throw new ApiError(409, 'This complaint has already been rated');
      }

      complaint.rating = {
        stars,
        comment: comment || '',
        ratedAt: new Date(),
      };

      if (complaint.assignedWorkerId) {
        const worker = await MaintenanceWorker.findById(complaint.assignedWorkerId).session(session);
        if (worker) {
          const nextCount = worker.ratingCount + 1;
          const nextAverage = Number(
            ((worker.averageRating * worker.ratingCount + stars) / nextCount).toFixed(2)
          );
          worker.ratingCount = nextCount;
          worker.averageRating = nextAverage;
          if (!complaint.workerJobCounted) {
            worker.completedJobsCount += 1;
            complaint.workerJobCounted = true;
          }
          await worker.save({ session });
        }
      }

      await complaint.save({ session });
    });
  } finally {
    await session.endSession();
  }

  return getComplaintDetail({ user, complaintId });
}

module.exports = {
  OVERDUE_HOURS,
  OVERDUE_MS,
  STALE_DAYS,
  STALE_MS,
  AUTO_CLOSE_DAYS,
  AUTO_CLOSE_MS,
  NUDGE_COOLDOWN_MS,
  ALLOWED_TRANSITIONS,
  isComplaintOverdue,
  isComplaintStale,
  serializeComplaint,
  serializeComplaints,
  canUserAccessComplaint,
  createComplaint,
  listMyComplaints,
  listQueueComplaints,
  getComplaintDetail,
  acknowledgeComplaint,
  assignWorker,
  updateComplaintStatus,
  confirmResolution,
  nudgeComplaint,
  reopenComplaint,
  rateComplaint,
};
