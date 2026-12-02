const { sendResponse, asyncHandler } = require('../utils/response');
const notificationService = require('../services/notificationService');

const listNotifications = asyncHandler(async (req, res) => {
  const { notifications, unreadCount, meta } = await notificationService.listMyNotifications({
    userId: req.user._id,
    query: req.query,
  });

  return sendResponse(res, {
    data: { notifications, unreadCount },
    message: 'Notifications fetched',
    meta,
  });
});

const getUnreadCount = asyncHandler(async (req, res) => {
  const result = await notificationService.getUnreadCount({
    userId: req.user._id,
  });

  return sendResponse(res, {
    data: result,
    message: 'Unread count fetched',
  });
});

const markRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markNotificationRead({
    userId: req.user._id,
    notificationId: req.params.id,
  });

  return sendResponse(res, {
    data: { notification },
    message: 'Notification marked as read',
  });
});

const markAllRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsRead({
    userId: req.user._id,
  });

  return sendResponse(res, {
    data: result,
    message: 'All notifications marked as read',
  });
});

module.exports = {
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
};
