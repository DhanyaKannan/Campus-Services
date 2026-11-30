const ApiError = require('../utils/ApiError');
const { EventVendor } = require('../models/EventVendor');
const { recordAuditLog, getClientIp } = require('../utils/audit');
const { sendResponse, parsePagination, buildPaginationMeta, asyncHandler } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');

function serializeVendor(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (!obj.consentGiven) {
    obj.phone = null;
  }
  return obj;
}

const listVendors = asyncHandler(async (req, res) => {
  const { search, category, verified, includeUnconsented } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {};
  if (req.user.role === 'admin') {
    if (includeUnconsented !== true) {
      filter.consentGiven = true;
    }
    if (verified !== undefined) {
      filter.isVerified = verified;
    }
  } else {
    // Non-admins only browse verified, consent-given vendors
    filter.isVerified = true;
    filter.consentGiven = true;
  }

  if (category) filter.category = category;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { businessName: regex },
      { contactPerson: regex },
      { campusTags: regex },
      { priceRange: regex },
    ];
  }

  const [rows, total] = await Promise.all([
    EventVendor.find(filter).sort({ isVerified: -1, businessName: 1 }).skip(skip).limit(limit),
    EventVendor.countDocuments(filter),
  ]);

  return sendResponse(res, {
    data: { vendors: rows.map(serializeVendor) },
    message: 'Event vendors fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

const getVendor = asyncHandler(async (req, res) => {
  const vendor = await EventVendor.findById(req.params.id);
  if (!vendor) {
    throw new ApiError(404, 'Event vendor not found');
  }

  if (req.user.role !== 'admin' && (!vendor.isVerified || !vendor.consentGiven)) {
    throw new ApiError(404, 'Event vendor not found');
  }

  return sendResponse(res, {
    data: { vendor: serializeVendor(vendor) },
    message: 'Event vendor fetched',
  });
});

const createVendor = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (payload.consentGiven) {
    payload.consentRecordedBy = req.user._id;
  }

  const vendor = await EventVendor.create(payload);

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'VENDOR_CREATED',
    targetModel: 'EventVendor',
    targetId: vendor._id,
    before: null,
    after: vendor.toObject(),
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { vendor: serializeVendor(vendor) },
    message: 'Event vendor created',
  });
});

const updateVendor = asyncHandler(async (req, res) => {
  const vendor = await EventVendor.findById(req.params.id);
  if (!vendor) {
    throw new ApiError(404, 'Event vendor not found');
  }

  const before = vendor.toObject();
  Object.assign(vendor, req.body);

  if (req.body.consentGiven === true && !vendor.consentRecordedBy) {
    vendor.consentRecordedBy = req.user._id;
  } else if (req.body.consentGiven === false) {
    vendor.consentRecordedBy = null;
    vendor.isVerified = false;
    vendor.verifiedBy = null;
    vendor.verifiedAt = null;
  }

  await vendor.save();

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'VENDOR_UPDATED',
    targetModel: 'EventVendor',
    targetId: vendor._id,
    before,
    after: vendor.toObject(),
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { vendor: serializeVendor(vendor) },
    message: 'Event vendor updated',
  });
});

const verifyVendor = asyncHandler(async (req, res) => {
  const vendor = await EventVendor.findById(req.params.id);
  if (!vendor) {
    throw new ApiError(404, 'Event vendor not found');
  }

  const { isVerified } = req.body;
  if (isVerified && !vendor.consentGiven) {
    throw new ApiError(400, 'Vendor consent must be recorded before verifying');
  }

  const before = {
    isVerified: vendor.isVerified,
    verifiedBy: vendor.verifiedBy,
    verifiedAt: vendor.verifiedAt,
  };

  vendor.isVerified = isVerified;
  vendor.verifiedBy = isVerified ? req.user._id : null;
  vendor.verifiedAt = isVerified ? new Date() : null;
  await vendor.save();

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: isVerified ? 'VENDOR_VERIFIED' : 'VENDOR_UNVERIFIED',
    targetModel: 'EventVendor',
    targetId: vendor._id,
    before,
    after: {
      isVerified: vendor.isVerified,
      verifiedBy: vendor.verifiedBy,
      verifiedAt: vendor.verifiedAt,
    },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { vendor: serializeVendor(vendor) },
    message: isVerified ? 'Vendor verified' : 'Vendor verification removed',
  });
});

const deleteVendor = asyncHandler(async (req, res) => {
  const vendor = await EventVendor.findById(req.params.id);
  if (!vendor) {
    throw new ApiError(404, 'Event vendor not found');
  }

  const before = vendor.toObject();
  await vendor.softDelete(req.user._id);

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'VENDOR_DELETED',
    targetModel: 'EventVendor',
    targetId: vendor._id,
    before,
    after: { deletedAt: vendor.deletedAt, deletedBy: vendor.deletedBy },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { id: vendor._id },
    message: 'Event vendor deleted',
  });
});

module.exports = {
  listVendors,
  getVendor,
  createVendor,
  updateVendor,
  verifyVendor,
  deleteVendor,
};
