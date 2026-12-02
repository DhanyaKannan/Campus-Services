const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { HOSTEL_TYPES } = require('./HostelBlock');
const { ACADEMIC_LEVELS } = require('./HostelAllocation');

const OUTPASS_STATUSES = [
  'requested',
  'approved',
  'rejected',
  'active',
  'returned',
  'expired',
  'cancelled',
  'late_return',
];

const SEGMENT_KINDS = ['original', 'extension'];
const SEGMENT_STATUSES = ['requested', 'approved', 'rejected'];
const MOVEMENT_TYPES = ['OUT', 'IN'];
const MOVEMENT_METHODS = ['qr', 'code'];

const segmentSchema = new mongoose.Schema({
  from: { type: Date, required: true },
  to: { type: Date, required: true },
  kind: { type: String, enum: SEGMENT_KINDS, required: true },
  status: { type: String, enum: SEGMENT_STATUSES, required: true, default: 'requested' },
  requestedAt: { type: Date, default: Date.now },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  decidedAt: { type: Date, default: null },
  note: { type: String, trim: true, default: '', maxlength: 500 },
});

const movementSchema = new mongoose.Schema(
  {
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    at: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    method: { type: String, enum: MOVEMENT_METHODS, required: true, default: 'code' },
    lateByMinutes: { type: Number, default: 0, min: 0 },
    note: { type: String, trim: true, default: '', maxlength: 500 },
  },
  { _id: false }
);

const outPassSchema = new mongoose.Schema(
  {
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
    hostelBlock: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    level: {
      type: String,
      enum: ACADEMIC_LEVELS,
      required: true,
      index: true,
    },
    roomNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 40,
    },
    reasonCategory: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    reasonNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    status: {
      type: String,
      enum: OUTPASS_STATUSES,
      default: 'requested',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    totpSecret: {
      type: String,
      required: true,
      select: false,
    },
    segments: {
      type: [segmentSchema],
      default: [],
    },
    movements: {
      type: [movementSchema],
      default: [],
    },
    currentApproverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    approvalEscalationLevel: {
      type: Number,
      enum: [0, 1, 2],
      default: 0,
    },
    failedVerifyAttempts: {
      type: Number,
      default: 0,
    },
    verifyLockedUntil: {
      type: Date,
      default: null,
    },
    reminderDueAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.totpSecret;
        delete ret.__v;
        return ret;
      },
    },
  }
);

outPassSchema.plugin(softDeletePlugin);

outPassSchema.index({ studentId: 1, createdAt: -1 });
outPassSchema.index({ blockId: 1, level: 1, status: 1 });

const OutPass = mongoose.model('OutPass', outPassSchema);

module.exports = {
  OutPass,
  OUTPASS_STATUSES,
  SEGMENT_KINDS,
  SEGMENT_STATUSES,
  MOVEMENT_TYPES,
  MOVEMENT_METHODS,
};
