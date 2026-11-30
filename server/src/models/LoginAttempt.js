const mongoose = require('mongoose');

/**
 * Tracks failed login attempts per (email + ip) pair so an attacker cannot
 * lock out a legitimate user from other networks/locations.
 */
const loginAttemptSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    ip: {
      type: String,
      required: true,
      trim: true,
    },
    failures: {
      type: Number,
      default: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    lastFailureAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

loginAttemptSchema.index({ email: 1, ip: 1 }, { unique: true });

const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema);

module.exports = LoginAttempt;
