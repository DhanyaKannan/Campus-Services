const ApiError = require('../utils/ApiError');
const { asyncHandler, sendResponse } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const feeService = require('../services/feeService');

function extractCsvText(req) {
  if (req.file && req.file.buffer) {
    return {
      csvText: req.file.buffer.toString('utf8'),
      fileName: req.file.originalname || 'fees.csv',
    };
  }
  return {
    csvText: req.body?.csvText || '',
    fileName: req.body?.fileName || 'fees.csv',
  };
}

const listStructures = asyncHandler(async (req, res) => {
  const structures = await feeService.listFeeStructures({ query: req.query });
  return sendResponse(res, {
    data: { structures },
    message: 'Fee structures fetched',
  });
});

const createStructure = asyncHandler(async (req, res) => {
  const structure = await feeService.createFeeStructure({
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { structure },
    message: 'Fee structure created',
  });
});

const updateStructure = asyncHandler(async (req, res) => {
  const structure = await feeService.updateFeeStructure({
    id: req.params.id,
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { structure },
    message: 'Fee structure updated',
  });
});

const deleteStructure = asyncHandler(async (req, res) => {
  const result = await feeService.deleteFeeStructure({
    id: req.params.id,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: result,
    message: 'Fee structure removed',
  });
});

const previewImport = asyncHandler(async (req, res) => {
  const { csvText } = extractCsvText(req);
  if (!csvText.trim()) {
    throw new ApiError(400, 'CSV content or file is required');
  }
  const preview = await feeService.previewFeeCsv({ csvText });
  return sendResponse(res, {
    data: { preview },
    message: 'Fee payment CSV preview generated',
  });
});

const confirmImport = asyncHandler(async (req, res) => {
  const { csvText, fileName } = extractCsvText(req);
  if (!csvText.trim()) {
    throw new ApiError(400, 'CSV content or file is required');
  }
  const result = await feeService.confirmFeeCsv({
    csvText,
    fileName,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: result,
    message: 'Fee payments imported successfully',
  });
});

const listImports = asyncHandler(async (_req, res) => {
  const imports = await feeService.listFeeImports();
  return sendResponse(res, {
    data: { imports },
    message: 'Fee import history fetched',
  });
});

const listRecords = asyncHandler(async (req, res) => {
  const data = await feeService.listFeeRecords({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data,
    message: 'Student fee statuses fetched',
  });
});

const exportUnpaidCsv = asyncHandler(async (req, res) => {
  const csv = await feeService.exportUnpaidFeesCsv({
    user: req.user,
    query: req.query,
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="unpaid-hostel-fees.csv"');
  return res.status(200).send(csv);
});

const sendReminders = asyncHandler(async (req, res) => {
  const result = await feeService.sendDuesReminders({
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: result,
    message: 'Dues reminders processed',
  });
});

const getMyFees = asyncHandler(async (req, res) => {
  const data = await feeService.getMyFeeStatus({ user: req.user });
  return sendResponse(res, {
    data,
    message: 'Your fee status fetched',
  });
});

module.exports = {
  listStructures,
  createStructure,
  updateStructure,
  deleteStructure,
  previewImport,
  confirmImport,
  listImports,
  listRecords,
  exportUnpaidCsv,
  sendReminders,
  getMyFees,
};
