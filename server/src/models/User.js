const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const ROLES = ['student', 'warden', 'staff', 'admin', 'security', 'office'];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ROLES,
      default: 'student',
      index: true,
    },
    rollNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: 40,
    },
    blockId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostelBlock',
      default: null,
      index: true,
    },
    allocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostelAllocation',
      default: null,
      index: true,
    },
    allocationStatus: {
      type: String,
      enum: ['pending', 'linked', 'legacy'],
      default: 'legacy',
      index: true,
    },
    hostelType: {
      type: String,
      enum: ['boys', 'girls', ''],
      default: '',
    },
    level: {
      type: String,
      enum: ['UG', 'PG', ''],
      default: '',
    },
    roomNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 40,
    },
    roomType: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },
    hostelBlock: {
      type: String,
      trim: true,
      default: '',
    },
    hostelBlocks: {
      type: [String],
      default: [],
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    verificationTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    verificationExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    resetPasswordTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    deviceTokens: {
      type: [String],
      default: [],
    },
    noShowStrikes: {
      type: Number,
      default: 0,
    },
    noShowStrikeDates: {
      type: [Date],
      default: [],
    },
    claimBlockedUntil: {
      type: Date,
      default: null,
    },
    profilePhoto: {
      type: {
        fileId: { type: String, required: true },
        mime: { type: String, required: true },
        size: { type: Number, required: true },
      },
      default: null,
    },
    profilePhotoConsent: {
      type: Boolean,
      default: false,
    },
    profilePhotoConsentAt: {
      type: Date,
      default: null,
    },
    canPostNotices: {
      type: Boolean,
      default: false,
    },
    messId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Mess',
      default: null,
      index: true,
    },
    dietPreference: {
      type: String,
      enum: ['', 'veg', 'non_veg'],
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.verificationTokenHash;
        delete ret.verificationExpiresAt;
        delete ret.resetPasswordTokenHash;
        delete ret.resetPasswordExpiresAt;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.plugin(softDeletePlugin);

// Partial unique index allows re-registering an email if a prior record was soft-deleted
userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

userSchema.index(
  { rollNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null, rollNumber: { $gt: '' } },
  }
);

const User = mongoose.model('User', userSchema);

module.exports = {
  User,
  ROLES,
};
