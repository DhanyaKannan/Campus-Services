const { sendResponse, asyncHandler } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const outPassService = require('../services/outPassService');

const createOutPass = asyncHandler(async (req, res) => {
  const outPass = await outPassService.createStudentOutPass({
    user: req.user,
    body: req.body,
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { outPass },
    message: 'Out pass request submitted',
  });
});

const generateDirect = asyncHandler(async (req, res) => {
  const outPass = await outPassService.generateDirectOutPass({
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { outPass },
    message: 'Out pass generated',
  });
});

const listMyOutPasses = asyncHandler(async (req, res) => {
  const { outPasses, meta } = await outPassService.listMyOutPasses({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: { outPasses },
    message: 'My out passes fetched',
    meta,
  });
});

const getMyActive = asyncHandler(async (req, res) => {
  const result = await outPassService.getMyActiveOutPass({
    user: req.user,
  });
  return sendResponse(res, {
    data: result,
    message: 'Active out pass fetched',
  });
});

const getMyWardenContact = asyncHandler(async (req, res) => {
  const contact = await outPassService.getMyWardenContact({
    user: req.user,
  });
  return sendResponse(res, {
    data: { contact },
    message: 'Warden contact fetched',
  });
});

const getOutPassDetail = asyncHandler(async (req, res) => {
  const outPass = await outPassService.getOutPassDetail({
    user: req.user,
    outPassId: req.params.id,
  });
  return sendResponse(res, {
    data: { outPass },
    message: 'Out pass fetched',
  });
});

const requestExtension = asyncHandler(async (req, res) => {
  const outPass = await outPassService.requestExtension({
    user: req.user,
    outPassId: req.params.id,
    body: req.body,
  });
  return sendResponse(res, {
    data: { outPass },
    message: 'Extension request submitted',
  });
});

const decideOutPass = asyncHandler(async (req, res) => {
  const outPass = await outPassService.decideOutPass({
    user: req.user,
    outPassId: req.params.id,
    decision: req.body.decision,
    reason: req.body.reason,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { outPass },
    message: `Out pass ${req.body.decision === 'approve' ? 'approved' : 'rejected'}`,
  });
});

const cancelOutPass = asyncHandler(async (req, res) => {
  const outPass = await outPassService.cancelMyOutPass({
    user: req.user,
    outPassId: req.params.id,
  });
  return sendResponse(res, {
    data: { outPass },
    message: 'Out pass cancelled',
  });
});

const listRegister = asyncHandler(async (req, res) => {
  const { outPasses, meta } = await outPassService.listOutPassRegister({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: { outPasses },
    message: 'Out pass register fetched',
    meta,
  });
});

const exportRegisterCsv = asyncHandler(async (req, res) => {
  const csv = await outPassService.exportOutPassRegisterCsv({
    user: req.user,
    query: req.query,
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="outpass-register.csv"');
  return res.status(200).send(csv);
});

/* -------------------- Security Gate Controllers -------------------- */

const verifyGate = asyncHandler(async (req, res) => {
  const verification = await outPassService.verifyAtGate({
    passId: req.body.passId,
    rollNumber: req.body.rollNumber,
    code: req.body.code,
  });
  return sendResponse(res, {
    data: { verification },
    message: verification.valid ? 'Out pass verified' : verification.reason,
  });
});

const recordGateOut = asyncHandler(async (req, res) => {
  const result = await outPassService.recordGateOut({
    actor: req.user,
    passId: req.body.passId,
    code: req.body.code,
    method: req.body.method,
    note: req.body.note,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: result,
    message: 'Exit (OUT) recorded',
  });
});

const recordGateIn = asyncHandler(async (req, res) => {
  const result = await outPassService.recordGateIn({
    actor: req.user,
    passId: req.body.passId,
    code: req.body.code,
    method: req.body.method,
    note: req.body.note,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: result,
    message:
      result.pass.status === 'late_return'
        ? 'Late return (IN) recorded and flagged to warden'
        : 'Return (IN) recorded',
  });
});

const listGateCurrentlyOut = asyncHandler(async (_req, res) => {
  const passes = await outPassService.listGateCurrentlyOut({ overdueOnly: false });
  return sendResponse(res, {
    data: { passes },
    message: 'Currently out passes fetched',
  });
});

const listGateOverdue = asyncHandler(async (_req, res) => {
  const passes = await outPassService.listGateCurrentlyOut({ overdueOnly: true });
  return sendResponse(res, {
    data: { passes },
    message: 'Overdue passes fetched',
  });
});

module.exports = {
  createOutPass,
  generateDirect,
  listMyOutPasses,
  getMyActive,
  getMyWardenContact,
  getOutPassDetail,
  requestExtension,
  decideOutPass,
  cancelOutPass,
  listRegister,
  exportRegisterCsv,
  verifyGate,
  recordGateOut,
  recordGateIn,
  listGateCurrentlyOut,
  listGateOverdue,
};
