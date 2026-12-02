const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { ACADEMIC_LEVELS } = require('./HostelAllocation');

const ATTENDANCE_STATUSES = ['present', 'absent', 'on_outpass', 'on_leave'];
const ATTENDANCE_METHODS = ['qr', 'code', 'system', 'warden_override'];

const locationProofSchema = new mongoose.Schema(
  {
    insideGeofence: { type: Boolean, required: true },
    distanceMeters: { type: Number, required: true, min: 0 },
    accuracyMeters: { type: Number, required: true, min: 0 },
    markedAt: { type: Date, required: true },
    method: { type: String, enum: ['qr', 'code'], required: true },
    onCampusNetwork: { type: String, enum: ['true', 'unknown'], default: 'unknown' },
  },
  { _id: false }
);

const attendanceRecordSchema = new mongoose.Schema(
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
    rollNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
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
      enum: ACADEMIC_LEVELS,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ATTENDANCE_STATUSES,
      required: true,
      index: true,
    },
    markedAt: {
      type: Date,
      default: null,
    },
    method: {
      type: String,
      enum: ATTENDANCE_METHODS,
      default: 'code',
    },
    // Strictly stores geofence proof metadata only — NEVER raw coordinates.
    locationProof: {
      type: locationProofSchema,
      default: null,
    },
    overrideReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    overriddenBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

attendanceRecordSchema.plugin(softDeletePlugin);

attendanceRecordSchema.index(
  { sessionId: 1, studentId: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const AttendanceRecord = mongoose.model('AttendanceRecord', attendanceRecordSchema);

module.exports = {
  AttendanceRecord,
  ATTENDANCE_STATUSES,
  ATTENDANCE_METHODS,
};
