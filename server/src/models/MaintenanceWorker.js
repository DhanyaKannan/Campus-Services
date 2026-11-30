const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const WORKER_TRADES = ['mason', 'painter', 'electrician', 'carpenter', 'plumber', 'other'];
const WORKER_AVAILABILITY = ['available', 'busy', 'unavailable'];

const maintenanceWorkerSchema = new mongoose.Schema(
  {
    trade: {
      type: String,
      enum: WORKER_TRADES,
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    alternatePhone: {
      type: String,
      trim: true,
      default: '',
      maxlength: 30,
    },
    specialties: {
      type: [String],
      default: [],
    },
    rateNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    availability: {
      type: String,
      enum: WORKER_AVAILABILITY,
      default: 'available',
      index: true,
    },
    consentGiven: {
      type: Boolean,
      default: false,
      index: true,
    },
    consentRecordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    previousCampusWorks: {
      type: [String],
      default: [],
    },
    averageRating: {
      type: Number,
      default: 0,
    },
    ratingCount: {
      type: Number,
      default: 0,
    },
    completedJobsCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

maintenanceWorkerSchema.plugin(softDeletePlugin);

const MaintenanceWorker = mongoose.model('MaintenanceWorker', maintenanceWorkerSchema);

module.exports = {
  MaintenanceWorker,
  WORKER_TRADES,
  WORKER_AVAILABILITY,
};
