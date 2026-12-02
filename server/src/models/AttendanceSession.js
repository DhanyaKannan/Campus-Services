const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { HOSTEL_TYPES } = require('./HostelBlock');
const { ACADEMIC_LEVELS } = require('./HostelAllocation');

const ATTENDANCE_SESSION_STATUSES = ['open', 'closed'];

const attendanceSessionSchema = new mongoose.Schema(
  {
    hostelType: {
      type: String,
      enum: HOSTEL_TYPES,
      required: true,
      index: true,
    },
    blockId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostelBlock',
      required: true,
      index: true,
    },
    level: {
      type: String,
      enum: [...ACADEMIC_LEVELS, ''],
      default: '',
      index: true,
    },
    coveredLevels: {
      type: [String],
      enum: ACADEMIC_LEVELS,
      default: ['UG', 'PG'],
    },
    date: {
      type: String, // YYYY-MM-DD (IST)
      required: true,
      index: true,
    },
    windowStart: {
      type: Date,
      required: true,
      index: true,
    },
    windowEnd: {
      type: Date,
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    codeSecret: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ATTENDANCE_SESSION_STATUSES,
      default: 'open',
      index: true,
    },
    closedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

attendanceSessionSchema.plugin(softDeletePlugin);
attendanceSessionSchema.index({ blockId: 1, date: -1, status: 1 });

const AttendanceSession = mongoose.model('AttendanceSession', attendanceSessionSchema);

module.exports = {
  AttendanceSession,
  ATTENDANCE_SESSION_STATUSES,
};
