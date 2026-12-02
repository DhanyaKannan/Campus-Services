const { sendResponse, asyncHandler } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const complaintService = require('../services/complaintService');

const createComplaint = asyncHandler(async (req, res) => {
  const complaint = await complaintService.createComplaint({
    user: req.user,
    body: req.body,
    files: req.files || [],
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { complaint },
    message: 'Complaint submitted successfully',
  });
});

const listMyComplaints = asyncHandler(async (req, res) => {
  const { complaints, meta } = await complaintService.listMyComplaints({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    data: { complaints },
    message: 'My complaints fetched',
    meta,
  });
});

const listQueueComplaints = asyncHandler(async (req, res) => {
  const { complaints, meta } = await complaintService.listQueueComplaints({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    data: { complaints },
    message: 'Complaint queue fetched',
    meta,
  });
});

const getComplaintDetail = asyncHandler(async (req, res) => {
  const complaint = await complaintService.getComplaintDetail({
    user: req.user,
    complaintId: req.params.id,
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Complaint detail fetched',
  });
});

const acknowledgeComplaint = asyncHandler(async (req, res) => {
  const complaint = await complaintService.acknowledgeComplaint({
    user: req.user,
    complaintId: req.params.id,
    note: req.body.note,
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Complaint acknowledged',
  });
});

const assignWorker = asyncHandler(async (req, res) => {
  const complaint = await complaintService.assignWorker({
    user: req.user,
    complaintId: req.params.id,
    workerId: req.body.workerId,
    note: req.body.note,
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Worker assigned to complaint',
  });
});

const updateStatus = asyncHandler(async (req, res) => {
  const complaint = await complaintService.updateComplaintStatus({
    user: req.user,
    complaintId: req.params.id,
    status: req.body.status,
    note: req.body.note,
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Complaint status updated',
  });
});

const confirmResolution = asyncHandler(async (req, res) => {
  const complaint = await complaintService.confirmResolution({
    user: req.user,
    complaintId: req.params.id,
    note: req.body.note,
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Complaint resolution confirmed',
  });
});

const nudgeComplaint = asyncHandler(async (req, res) => {
  const complaint = await complaintService.nudgeComplaint({
    user: req.user,
    complaintId: req.params.id,
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Nudge sent to current complaint owner',
  });
});

const reopenComplaint = asyncHandler(async (req, res) => {
  const complaint = await complaintService.reopenComplaint({
    user: req.user,
    complaintId: req.params.id,
    note: req.body.note,
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Complaint reopened',
  });
});

const rateComplaint = asyncHandler(async (req, res) => {
  const complaint = await complaintService.rateComplaint({
    user: req.user,
    complaintId: req.params.id,
    stars: req.body.stars,
    comment: req.body.comment,
  });

  return sendResponse(res, {
    data: { complaint },
    message: 'Rating submitted',
  });
});

module.exports = {
  createComplaint,
  listMyComplaints,
  listQueueComplaints,
  getComplaintDetail,
  acknowledgeComplaint,
  assignWorker,
  updateStatus,
  confirmResolution,
  nudgeComplaint,
  reopenComplaint,
  rateComplaint,
};
