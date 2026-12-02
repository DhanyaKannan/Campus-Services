const mongoose = require('mongoose');

const NOTIFICATION_TYPES = ['complaint', 'food', 'freelancer', 'account', 'hostel', 'outpass'];

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      default: 'account',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    body: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    refType: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    link: {
      type: String,
      trim: true,
      default: '',
      maxlength: 200,
    },
    readAt: {
      type: Date,
      default: null,
      index: true,
    },
    reminderDueAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = {
  Notification,
  NOTIFICATION_TYPES,
};
