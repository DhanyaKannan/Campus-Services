const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const ROLES = ['student', 'warden', 'staff', 'admin'];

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

const User = mongoose.model('User', userSchema);

module.exports = {
  User,
  ROLES,
};
