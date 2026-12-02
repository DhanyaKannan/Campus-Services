const mongoose = require('mongoose');

const attendanceAttemptSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AttendanceSession',
      required: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    failedAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

attendanceAttemptSchema.index({ sessionId: 1, studentId: 1 }, { unique: true });

const AttendanceAttempt = mongoose.model('AttendanceAttempt', attendanceAttemptSchema);

module.exports = {
  AttendanceAttempt,
};
