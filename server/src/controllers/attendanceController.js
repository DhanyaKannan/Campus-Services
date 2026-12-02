const { asyncHandler, sendResponse } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const attendanceService = require('../services/attendanceService');

const openSession = asyncHandler(async (req, res) => {
  const session = await attendanceService.openSession({
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { session },
    message: 'Attendance session opened',
  });
});

const closeSession = asyncHandler(async (req, res) => {
  const session = await attendanceService.closeSessionEarly({
    user: req.user,
    sessionId: req.params.id,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { session },
    message: 'Attendance session closed',
  });
});

const getLiveCode = asyncHandler(async (req, res) => {
  const liveCode = await attendanceService.getSessionLiveCode({
    user: req.user,
    sessionId: req.params.id,
  });
  return sendResponse(res, {
    data: { liveCode },
    message: 'Live attendance code fetched',
  });
});

const listSessions = asyncHandler(async (req, res) => {
  const sessions = await attendanceService.listSessions({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: { sessions },
    message: 'Attendance sessions fetched',
  });
});

const getSessionDetail = asyncHandler(async (req, res) => {
  const detail = await attendanceService.getSessionDetail({
    user: req.user,
    sessionId: req.params.id,
  });
  return sendResponse(res, {
    data: detail,
    message: 'Attendance session detail fetched',
  });
});

const markAttendance = asyncHandler(async (req, res) => {
  const record = await attendanceService.markAttendance({
    user: req.user,
    sessionId: req.params.id,
    body: req.body,
    clientIp: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { record },
    message: 'Attendance marked successfully',
  });
});

const overrideAttendance = asyncHandler(async (req, res) => {
  const record = await attendanceService.overrideAttendance({
    user: req.user,
    sessionId: req.params.id,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { record },
    message: 'Attendance status overridden',
  });
});

const getSummary = asyncHandler(async (req, res) => {
  const summary = await attendanceService.getScopedSummary({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: summary,
    message: 'Attendance summary fetched',
  });
});

const exportCsv = asyncHandler(async (req, res) => {
  const csv = await attendanceService.exportScopedCsv({
    user: req.user,
    query: req.query,
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="hostel-attendance.csv"');
  return res.status(200).send(csv);
});

const getMyAttendance = asyncHandler(async (req, res) => {
  const data = await attendanceService.getMyAttendance({ user: req.user });
  return sendResponse(res, {
    data,
    message: 'Student attendance history fetched',
  });
});

module.exports = {
  openSession,
  closeSession,
  getLiveCode,
  listSessions,
  getSessionDetail,
  markAttendance,
  overrideAttendance,
  getSummary,
  exportCsv,
  getMyAttendance,
};
