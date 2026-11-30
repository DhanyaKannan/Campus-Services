const ApiError = require('../utils/ApiError');
const ManagementContact = require('../models/ManagementContact');
const { recordAuditLog, getClientIp } = require('../utils/audit');
const { sendResponse, parsePagination, buildPaginationMeta, asyncHandler } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');

const listContacts = asyncHandler(async (req, res) => {
  const { search } = req.query;
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50 });

  const filter = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: regex }, { name: regex }, { office: regex }, { phone: regex }];
  }

  const [contacts, total] = await Promise.all([
    ManagementContact.find(filter).sort({ order: 1, name: 1 }).skip(skip).limit(limit),
    ManagementContact.countDocuments(filter),
  ]);

  return sendResponse(res, {
    data: { contacts },
    message: 'Management contacts fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

const createContact = asyncHandler(async (req, res) => {
  const contact = await ManagementContact.create(req.body);

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'MANAGEMENT_CONTACT_CREATED',
    targetModel: 'ManagementContact',
    targetId: contact._id,
    before: null,
    after: contact.toObject(),
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { contact },
    message: 'Management contact created',
  });
});

const updateContact = asyncHandler(async (req, res) => {
  const contact = await ManagementContact.findById(req.params.id);
  if (!contact) {
    throw new ApiError(404, 'Management contact not found');
  }

  const before = contact.toObject();
  Object.assign(contact, req.body);
  await contact.save();

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'MANAGEMENT_CONTACT_UPDATED',
    targetModel: 'ManagementContact',
    targetId: contact._id,
    before,
    after: contact.toObject(),
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { contact },
    message: 'Management contact updated',
  });
});

const deleteContact = asyncHandler(async (req, res) => {
  const contact = await ManagementContact.findById(req.params.id);
  if (!contact) {
    throw new ApiError(404, 'Management contact not found');
  }

  const before = contact.toObject();
  await contact.softDelete(req.user._id);

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: 'MANAGEMENT_CONTACT_DELETED',
    targetModel: 'ManagementContact',
    targetId: contact._id,
    before,
    after: { deletedAt: contact.deletedAt, deletedBy: contact.deletedBy },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { id: contact._id },
    message: 'Management contact deleted',
  });
});

module.exports = {
  listContacts,
  createContact,
  updateContact,
  deleteContact,
};
