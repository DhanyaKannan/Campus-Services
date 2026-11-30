const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const FOOD_SOURCES = ['mess', 'canteen', 'event'];
const DIETARY_TYPES = ['veg', 'non_veg', 'vegan', 'mixed'];
const FOOD_POST_STATUSES = ['available', 'partially_claimed', 'claimed', 'expired', 'taken_down'];

const foodPostSchema = new mongoose.Schema(
  {
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    source: {
      type: String,
      enum: FOOD_SOURCES,
      required: true,
      index: true,
    },
    itemsDescription: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    dietaryType: {
      type: String,
      enum: DIETARY_TYPES,
      required: true,
      index: true,
    },
    totalPortions: {
      type: Number,
      required: true,
      min: 1,
    },
    remainingPortions: {
      type: Number,
      required: true,
      min: 0,
    },
    unclaimedPortions: {
      type: Number,
      default: 0,
      min: 0,
    },
    pickupLocation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    contactPhone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    photoFileId: {
      type: String,
      default: null,
    },
    cookedAt: {
      type: Date,
      required: true,
    },
    safeUntil: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: FOOD_POST_STATUSES,
      default: 'available',
      index: true,
    },
    takenDownBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    takedownReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    expiredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

foodPostSchema.plugin(softDeletePlugin);

foodPostSchema.index({ status: 1, safeUntil: 1 });

const FoodPost = mongoose.model('FoodPost', foodPostSchema);

module.exports = {
  FoodPost,
  FOOD_SOURCES,
  DIETARY_TYPES,
  FOOD_POST_STATUSES,
};
