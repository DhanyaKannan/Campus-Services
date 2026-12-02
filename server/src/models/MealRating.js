const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { MEAL_NAMES } = require('./DailyMenu');

const RATING_VALUES = ['good', 'ok', 'poor'];

const mealRatingSchema = new mongoose.Schema(
  {
    menuId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DailyMenu',
      required: true,
      index: true,
    },
    messId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Mess',
      required: true,
      index: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    meal: {
      type: String,
      enum: MEAL_NAMES,
      required: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    rating: {
      type: String,
      enum: RATING_VALUES,
      required: true,
    },
    comment: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
  },
  {
    timestamps: true,
  }
);

mealRatingSchema.plugin(softDeletePlugin);

mealRatingSchema.index(
  { menuId: 1, meal: 1, studentId: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const MealRating = mongoose.model('MealRating', mealRatingSchema);

module.exports = {
  MealRating,
  RATING_VALUES,
};
