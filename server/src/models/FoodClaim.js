const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const FOOD_CLAIM_STATUSES = ['claimed', 'picked_up', 'expired_unpicked', 'cancelled'];

const foodClaimSchema = new mongoose.Schema(
  {
    foodPostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FoodPost',
      required: true,
      index: true,
    },
    claimedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    portions: {
      type: Number,
      required: true,
      min: 1,
    },
    pickupCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z0-9]{6}$/,
    },
    pickupAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    pickupLocked: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: FOOD_CLAIM_STATUSES,
      default: 'claimed',
      index: true,
    },
    claimExpiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    pickedUpAt: {
      type: Date,
      default: null,
    },
    expiredAt: {
      type: Date,
      default: null,
    },
    strikeRecorded: {
      type: Boolean,
      default: false,
    },
    acknowledgedDisclaimer: {
      type: Boolean,
      required: true,
      validate: {
        validator: (v) => v === true,
        message: 'Safety disclaimer must be acknowledged',
      },
    },
  },
  {
    timestamps: true,
  }
);

foodClaimSchema.plugin(softDeletePlugin);

// Enforces at most one active claim per user per post
foodClaimSchema.index(
  { foodPostId: 1, claimedBy: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null, status: 'claimed' },
  }
);

const FoodClaim = mongoose.model('FoodClaim', foodClaimSchema);

module.exports = {
  FoodClaim,
  FOOD_CLAIM_STATUSES,
};
