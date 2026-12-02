const { sendResponse, asyncHandler } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const noticeService = require('../services/noticeService');

const previewAudience = asyncHandler(async (req, res) => {
  const preview = await noticeService.previewNoticeAudience({
    user: req.user,
    body: req.body,
  });
  return sendResponse(res, {
    data: { preview },
    message: 'Notice audience preview generated',
  });
});

const createNotice = asyncHandler(async (req, res) => {
  const notice = await noticeService.createNotice({
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { notice },
    message: 'Notice published',
  });
});

const listNotices = asyncHandler(async (req, res) => {
  const { notices, meta } = await noticeService.listNotices({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: { notices },
    message: 'Notices fetched',
    meta,
  });
});

const listManageNotices = asyncHandler(async (req, res) => {
  const { notices, meta } = await noticeService.listManageNotices({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: { notices },
    message: 'Managed notices fetched',
    meta,
  });
});

const getHighlights = asyncHandler(async (req, res) => {
  const highlights = await noticeService.getNoticeHighlights({
    user: req.user,
  });
  return sendResponse(res, {
    data: highlights,
    message: 'Notice highlights fetched',
  });
});

const getUnreadCount = asyncHandler(async (req, res) => {
  const result = await noticeService.getUnreadNoticeCount({
    user: req.user,
  });
  return sendResponse(res, {
    data: result,
    message: 'Unread notice count fetched',
  });
});

const markRead = asyncHandler(async (req, res) => {
  const read = await noticeService.markNoticeRead({
    user: req.user,
    noticeId: req.params.id,
  });
  return sendResponse(res, {
    data: { read },
    message: 'Notice marked as read',
  });
});

const acknowledge = asyncHandler(async (req, res) => {
  const acknowledgement = await noticeService.acknowledgeNotice({
    user: req.user,
    noticeId: req.params.id,
  });
  return sendResponse(res, {
    data: { acknowledgement },
    message: 'Notice acknowledged',
  });
});

const getAcknowledgements = asyncHandler(async (req, res) => {
  const summary = await noticeService.getNoticeAcknowledgements({
    user: req.user,
    noticeId: req.params.id,
  });
  return sendResponse(res, {
    data: summary,
    message: 'Notice acknowledgements fetched',
  });
});

const updateNotice = asyncHandler(async (req, res) => {
  const notice = await noticeService.updateNotice({
    user: req.user,
    noticeId: req.params.id,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { notice },
    message: 'Notice updated',
  });
});

const deleteNotice = asyncHandler(async (req, res) => {
  const notice = await noticeService.deleteNotice({
    user: req.user,
    noticeId: req.params.id,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { id: notice._id },
    message: 'Notice deleted',
  });
});

module.exports = {
  previewAudience,
  createNotice,
  listNotices,
  listManageNotices,
  getHighlights,
  getUnreadCount,
  markRead,
  acknowledge,
  getAcknowledgements,
  updateNotice,
  deleteNotice,
};
