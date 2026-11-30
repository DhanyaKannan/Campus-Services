const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const { Complaint, UNRESOLVED_STATUSES } = require('../models/Complaint');
const { MaintenanceWorker } = require('../models/MaintenanceWorker');
const FileRecord = require('../models/FileRecord');
const { sanitizeAndEncodeImage } = require('../middleware/upload');
const { getStorageDriver } = require('../storage');
const { recordAuditLog } = require('../utils/audit');
const { parsePagination, buildPaginationMeta } = require('../utils/response');

const OVERDUE_HOURS = 72;
const OVERDUE_MS = OVERDUE_HOURS * 60 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const ALLOWED_TRANSITIONS = {
  open: ['assigned', 'in_progress'],
  assigned: ['in_progress', 'resolved'],
  in_progress: ['resolved'],
  reopened: ['assigned', 'in_progress', 'resolved'],
  resolved: ['closed'],
  closed: [],
};

function getOverdueCutoff(now = new Date()) {
  return new Date(now.getTime() - OVERDUE_MS);
}

function isComplaintOverdue(complaint, now = new Date()) {
  if (!UNRESOLVED_STATUSES.includes(complaint.status)) {
    return false;
  }
  return new Date(complaint.createdAt).getTime() <= now.getTime() - OVERDUE_MS;
}

function serializeComplaint(doc, now = new Date()) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.isOverdue = isComplaintOverdue(obj, now);
  return obj;
}

/**
 * Enforces hostelBlock isolation for wardens and ownership for students at the query layer.
 */
function buildComplaintScope(user) {
  if (user.role === 'admin') {
    return {};
  }
  if (user.role === 'warden') {
    return { hostelBlock: { $in: user.hostelBlocks || [] } };
  }
  if (user.role === 'student') {
    return { studentId: user._id };
  }
  throw new ApiError(403, 'You do not have access to hostel complaints');
}

function canUserAccessComplaint(user, complaint) {
  if (user.role === 'admin') return true;
  if (user.role === 'student') {
    const sid = complaint.studentId?._id || complaint.studentId;
    return String(sid) === String(user._id);
  }
  if (user.role === 'warden') {
    return (user.hostelBlocks || []).includes(complaint.hostelBlock);
  }
  return false;
}

function buildListFilter({ baseScope, query }) {
  const andConditions = [];
  if (Object.keys(baseScope).length > 0) {
    andConditions.push(baseScope);
  }

  if (query.status) andConditions.push({ status: query.status });
  if (query.priority) andConditions.push({ priority: query.priority });
  if (query.category) andConditions.push({ category: query.category });
  if (query.block) andConditions.push({ hostelBlock: query.block });

  if (query.overdue !== undefined) {
    const cutoff = getOverdueCutoff();
    if (query.overdue) {
      andConditions.push({
        status: { $in: UNRESOLVED_STATUSES },
        createdAt: { $lte: cutoff },
      });
    } else {
      andConditions.push({
        $or: [
          { status: { $nin: UNRESOLVED_STATUSES } },
          { createdAt: { $gt: cutoff } },
        ],
      });
    }
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { $and: andConditions };
}

async function createComplaint({ user, body, files = [] }) {
  if (!user.hostelBlock || !user.hostelBlock.trim()) {
    throw new ApiError(400, 'Your account must have a hostelBlock configured before filing complaints');
  }

  const targetBlock = user.hostelBlock.trim();
  if (body.hostelBlock && body.hostelBlock.trim() !== targetBlock) {
    throw new ApiError(403, 'Students can only file complaints for their own hostel block');
  }

  // Duplicate detection within 24 hours for unresolved complaint in same block + room + category
  const duplicateSince = new Date(Date.now() - DUPLICATE_WINDOW_MS);
  const existingDuplicate = await Complaint.findOne({
    studentId: user._id,
    hostelBlock: targetBlock,
    roomNumber: body.roomNumber,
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
      roomNumber: body.roomNumber,
      priority: body.priority || 'medium',
      description: body.description,
      photos: savedFiles.map(({ fileId, mime, size }) => ({ fileId, mime, size })),
      status: 'open',
      statusHistory: [
        {
          status: 'open',
          updatedBy: user._id,
          note: 'Complaint filed',
          timestamp: new Date(),
        },
      ],
    });

    return serializeComplaint(complaint);
  } catch (err) {
    // Clean up persisted files and records if complaint creation fails
    await Promise.all(savedFiles.map((f) => driver.deleteFile(f.storageKey)));
    await FileRecord.deleteMany({ refId: complaintId }).catch(() => {});
    throw err;
  }
}

async function listMyComplaints({ user, query }) {
  const { page, limit, skip } = parsePagination(query);
  const filter = buildListFilter({
    baseScope: { studentId: user._id },
    query,
  });

  const [rows, total] = await Promise.all([
    Complaint.find(filter)
      .populate('assignedWorkerId', 'name trade phone isVerified averageRating')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Complaint.countDocuments(filter),
  ]);

  const now = new Date();
  return {
    complaints: rows.map((c) => serializeComplaint(c, now)),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function listQueueComplaints({ user, query }) {
  const { page, limit, skip } = parsePagination(query);
  const baseScope = buildComplaintScope(user);
  const filter = buildListFilter({ baseScope, query });

  const [rows, total] = await Promise.all([
    Complaint.find(filter)
      .populate('studentId', 'name email hostelBlock phone')
      .populate('assignedWorkerId', 'name trade phone isVerified averageRating')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Complaint.countDocuments(filter),
  ]);

  const now = new Date();
  return {
    complaints: rows.map((c) => serializeComplaint(c, now)),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getScopedComplaintOrThrow({ user, complaintId }) {
  const complaint = await Complaint.findById(complaintId)
    .populate('studentId', 'name email hostelBlock phone')
    .populate('assignedWorkerId', 'name trade phone isVerified averageRating completedJobsCount')
    .populate('assignedBy', 'name role')
    .populate('statusHistory.updatedBy', 'name role');

  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }

  if (!canUserAccessComplaint(user, complaint)) {
    throw new ApiError(403, 'You do not have permission to access this complaint');
  }

  return complaint;
}

async function getComplaintDetail({ user, complaintId }) {
  const complaint = await getScopedComplaintOrThrow({ user, complaintId });
  return serializeComplaint(complaint);
}

async function assignWorker({ user, complaintId, workerId, note, ip }) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (!canUserAccessComplaint(user, complaint)) {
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

  complaint.assignedWorkerId = worker._id;
  complaint.assignedBy = user._id;
  if (complaint.status === 'open' || complaint.status === 'reopened') {
    complaint.status = 'assigned';
  }
  complaint.statusHistory.push({
    status: complaint.status,
    updatedBy: user._id,
    note: note || `Assigned to ${worker.name} (${worker.trade})`,
    timestamp: new Date(),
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

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function updateComplaintStatus({ user, complaintId, status, note, ip }) {
  const complaint = await Complaint.findById(complaintId);
  if (!complaint) {
    throw new ApiError(404, 'Complaint not found');
  }
  if (!canUserAccessComplaint(user, complaint)) {
    throw new ApiError(403, 'You do not have permission to update this complaint');
  }

  if (complaint.status === status) {
    throw new ApiError(400, `Complaint is already in status "${status}"`);
  }

  const allowedNext = ALLOWED_TRANSITIONS[complaint.status] || [];
  const isAdminDirectClose =
    user.role === 'admin' && status === 'closed' && complaint.status !== 'closed';

  if (!allowedNext.includes(status) && !isAdminDirectClose) {
    throw new ApiError(
      400,
      `Invalid status transition from "${complaint.status}" to "${status}"`
    );
  }

  const before = { status: complaint.status };
  complaint.status = status;

  if (status === 'resolved') {
    complaint.resolvedAt = new Date();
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
    timestamp: new Date(),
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

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function reopenComplaint({ user, complaintId, note }) {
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
  if (!complaint.resolvedAt || Date.now() - complaint.resolvedAt.getTime() > REOPEN_WINDOW_MS) {
    throw new ApiError(400, 'Reopen window (7 days after resolution) has expired');
  }

  complaint.status = 'reopened';
  complaint.reopenCount += 1;
  complaint.statusHistory.push({
    status: 'reopened',
    updatedBy: user._id,
    note: note || 'Reopened by student',
    timestamp: new Date(),
  });
  await complaint.save();

  return getComplaintDetail({ user, complaintId: complaint._id });
}

async function rateComplaint({ user, complaintId, stars, comment }) {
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
  ALLOWED_TRANSITIONS,
  isComplaintOverdue,
  canUserAccessComplaint,
  createComplaint,
  listMyComplaints,
  listQueueComplaints,
  getComplaintDetail,
  assignWorker,
  updateComplaintStatus,
  reopenComplaint,
  rateComplaint,
};
