const mongoose = require('mongoose');

const noticeAckSchema = new mongoose.Schema(
  {
    noticeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notice',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    acknowledgedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

noticeAckSchema.index({ noticeId: 1, userId: 1 }, { unique: true });
noticeAckSchema.index({ userId: 1, noticeId: 1 });

const NoticeAck = mongoose.model('NoticeAck', noticeAckSchema);

module.exports = {
  NoticeAck,
};
