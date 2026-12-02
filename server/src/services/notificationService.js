const ApiError = require('../utils/ApiError');
const { Notification } = require('../models/Notification');
const { parsePagination, buildPaginationMeta } = require('../utils/response');

async function createNotification({
  userId,
  type = 'account',
  title,
  body = '',
  message = '',
  refType = '',
  refId = null,
  link = '',
  reminderDueAt = null,
  session = null,
}) {
  if (!userId) return null;
  const content = body || message || title;
  const resolvedLink =
    link ||
    (refType === 'complaint' && refId
      ? `/complaints/${String(refId)}`
      : refType === 'outpass' && refId
      ? '/outpass'
      : '');

  const doc = {
    userId,
    type,
    title,
    message: content,
    body: content,
    refType,
    refId,
    link: resolvedLink,
    reminderDueAt: reminderDueAt || null,
  };

  if (session) {
    const [created] = await Notification.create([doc], { session });
    return created;
  }
  return Notification.create(doc);
}

async function getUnreadCount({ userId }) {
  const unreadCount = await Notification.countDocuments({ userId, readAt: null });
  return { unreadCount };
}

async function listMyNotifications({ userId, query = {} }) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20 });

  const filter = { userId };
  if (query.unreadOnly === 'true') {
    filter.readAt = null;
  }

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, readAt: null }),
  ]);

  return {
    notifications,
    unreadCount,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function markNotificationRead({ userId, notificationId }) {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { readAt: new Date() } },
    { new: true }
  );

  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  return notification;
}

async function markAllNotificationsRead({ userId }) {
  const result = await Notification.updateMany(
    { userId, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return { modifiedCount: result.modifiedCount || 0 };
}

module.exports = {
  createNotification,
  getUnreadCount,
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
