const ApiError = require('../utils/ApiError');
const { MaintenanceWorker } = require('../models/MaintenanceWorker');
const { recordAuditLog, getClientIp } = require('../utils/audit');
const { sendResponse, parsePagination, buildPaginationMeta, asyncHandler } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');

const listWorkers = asyncHandler(async (req, res) => {
  const { search, trade, availability, verified, includeUnconsented } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {};
  // Workers without consentGiven cannot be listed (admins may opt in when reviewing pending records)
  if (!(req.user.role === 'admin' && includeUnconsented === true)) {
    filter.consentGiven = true;
  }

  if (trade) filter.trade = trade;
  if (availability) filter.availability = availability;
  if (verified !== undefined) filter.isVerified = verified;

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { phone: regex }, { alternatePhone: regex }, { specialties: regex }];
  }

  const [workers, total] = await Promise.all([
    MaintenanceWorker.find(filter)
      .sort({ isVerified: -1, name: 1 })
      .skip(skip)
      .limit(limit),
    MaintenanceWorker.countDocuments(filter),
  ]);

  return sendResponse(res, {
    data: { workers },
    message: 'Maintenance workers fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

const getWorker = asyncHandler(async (req, res) => {
  const worker = await MaintenanceWorker.findById(req.params.id);
  if (!worker) {
    throw new ApiError(404, 'Maintenance worker not found');
  }

  if (!worker.consentGiven && req.user.role !== 'admin') {
    throw new ApiError(404, 'Maintenance worker not found');
  }

  return sendResponse(res, {
    data: { worker },
    message: 'Maintenance worker fetched',
  });
});

const createWorker = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (payload.consentGiven) {
    payload.consentRecordedBy = req.user._id;
  }

  const worker = await MaintenanceWorker.create(payload);

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'WORKER_CREATED',
    targetModel: 'MaintenanceWorker',
    targetId: worker._id,
    before: null,
    after: worker.toObject(),
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { worker },
    message: 'Maintenance worker added',
  });
});

const updateWorker = asyncHandler(async (req, res) => {
  const worker = await MaintenanceWorker.findById(req.params.id);
  if (!worker) {
    throw new ApiError(404, 'Maintenance worker not found');
  }

  const before = worker.toObject();
  Object.assign(worker, req.body);

  if (req.body.consentGiven === true && !worker.consentRecordedBy) {
    worker.consentRecordedBy = req.user._id;
  } else if (req.body.consentGiven === false) {
    worker.consentRecordedBy = null;
  }

  await worker.save();

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'WORKER_UPDATED',
    targetModel: 'MaintenanceWorker',
    targetId: worker._id,
    before,
    after: worker.toObject(),
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { worker },
    message: 'Maintenance worker updated',
  });
});

const verifyWorker = asyncHandler(async (req, res) => {
  const worker = await MaintenanceWorker.findById(req.params.id);
  if (!worker) {
    throw new ApiError(404, 'Maintenance worker not found');
  }

  const { isVerified } = req.body;
  if (isVerified && !worker.consentGiven) {
    throw new ApiError(400, 'Worker consent must be recorded before verifying');
  }

  const before = {
    isVerified: worker.isVerified,
    verifiedBy: worker.verifiedBy,
    verifiedAt: worker.verifiedAt,
  };

  worker.isVerified = isVerified;
  worker.verifiedBy = isVerified ? req.user._id : null;
  worker.verifiedAt = isVerified ? new Date() : null;
  await worker.save();

  const after = {
    isVerified: worker.isVerified,
    verifiedBy: worker.verifiedBy,
    verifiedAt: worker.verifiedAt,
  };

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: isVerified ? 'WORKER_VERIFIED' : 'WORKER_UNVERIFIED',
    targetModel: 'MaintenanceWorker',
    targetId: worker._id,
    before,
    after,
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { worker },
    message: isVerified ? 'Worker verified' : 'Worker verification removed',
  });
});

const deleteWorker = asyncHandler(async (req, res) => {
  const worker = await MaintenanceWorker.findById(req.params.id);
  if (!worker) {
    throw new ApiError(404, 'Maintenance worker not found');
  }

  const before = worker.toObject();
  await worker.softDelete(req.user._id);

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'WORKER_DELETED',
    targetModel: 'MaintenanceWorker',
    targetId: worker._id,
    before,
    after: { deletedAt: worker.deletedAt, deletedBy: worker.deletedBy },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { id: worker._id },
    message: 'Maintenance worker deleted',
  });
});

module.exports = {
  listWorkers,
  getWorker,
  createWorker,
  updateWorker,
  verifyWorker,
  deleteWorker,
};
