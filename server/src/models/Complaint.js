const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const COMPLAINT_CATEGORIES = [
  'Electrical',
  'Plumbing',
  'Carpentry',
  'Masonry',
  'Painting',
  'Cleaning',
  'Other',
];

const COMPLAINT_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const COMPLAINT_STATUSES = [
  'open',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
  'reopened',
];

const UNRESOLVED_STATUSES = ['open', 'assigned', 'in_progress', 'reopened'];

const photoSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    note: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const ratingSchema = new mongoose.Schema(
  {
    stars: {
      type: Number,
      min: 1,
      max: 5,
      required: true,
    },
    comment: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    ratedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const complaintSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      enum: COMPLAINT_CATEGORIES,
      required: true,
      index: true,
    },
    hostelBlock: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    blockId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostelBlock',
      default: null,
      index: true,
    },
    hostelType: {
      type: String,
      enum: ['boys', 'girls', ''],
      default: '',
      index: true,
    },
    level: {
      type: String,
      enum: ['UG', 'PG', ''],
      default: '',
      index: true,
    },
    roomNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    priority: {
      type: String,
      enum: COMPLAINT_PRIORITIES,
      default: 'medium',
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    photos: {
      type: [photoSchema],
      default: [],
    },
    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      default: 'open',
    },
    assignedWorkerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MaintenanceWorker',
      default: null,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    rating: {
      type: ratingSchema,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    reopenCount: {
      type: Number,
      default: 0,
    },
    workerJobCounted: {
      type: Boolean,
      default: false,
    },
    ackDueAt: {
      type: Date,
      default: null,
      index: true,
    },
    resolveDueAt: {
      type: Date,
      default: null,
      index: true,
    },
    acknowledgedAt: {
      type: Date,
      default: null,
    },
    acknowledgedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    currentOwnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    escalationLevel: {
      type: Number,
      enum: [0, 1, 2],
      default: 0,
      index: true,
    },
    escalatedAt: {
      type: Date,
      default: null,
    },
    isStale: {
      type: Boolean,
      default: false,
      index: true,
    },
    staleAt: {
      type: Date,
      default: null,
    },
    lastNudgedAt: {
      type: Date,
      default: null,
    },
    nudgeCount: {
      type: Number,
      default: 0,
    },
    studentConfirmedAt: {
      type: Date,
      default: null,
    },
    autoCloseAt: {
      type: Date,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

complaintSchema.plugin(softDeletePlugin);

complaintSchema.index({ hostelBlock: 1, status: 1 });
complaintSchema.index({ blockId: 1, level: 1, status: 1 });
complaintSchema.index({ studentId: 1, createdAt: -1 });

const Complaint = mongoose.model('Complaint', complaintSchema);

module.exports = {
  Complaint,
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  UNRESOLVED_STATUSES,
};
