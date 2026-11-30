const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const FREELANCER_CATEGORIES = [
  'Web/App Development',
  'Graphic Design',
  'Video Editing',
  'Photography',
  'Academic Tutoring',
  'Event Hosting/Anchoring',
  'Other',
];

const freelancerProfileSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    headline: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      enum: FREELANCER_CATEGORIES,
      required: true,
      index: true,
    },
    skills: {
      type: [String],
      default: [],
    },
    portfolioUrls: {
      type: [String],
      default: [],
    },
    pricingModel: {
      type: String,
      trim: true,
      default: '',
      maxlength: 80,
    },
    rateNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    showPhone: {
      type: Boolean,
      default: false,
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
    isSuspended: {
      type: Boolean,
      default: false,
      index: true,
    },
    suspendedReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
  },
  {
    timestamps: true,
  }
);

freelancerProfileSchema.plugin(softDeletePlugin);

freelancerProfileSchema.index(
  { studentId: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const FreelancerProfile = mongoose.model('FreelancerProfile', freelancerProfileSchema);

module.exports = {
  FreelancerProfile,
  FREELANCER_CATEGORIES,
};
