const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const MEAL_NAMES = ['breakfast', 'lunch', 'snacks', 'dinner'];
const ITEM_DIETS = ['veg', 'non_veg', 'egg'];

const menuItemSchema = new mongoose.Schema(
  {
    itemName: { type: String, required: true, trim: true, maxlength: 120 },
    itemNameTa: { type: String, trim: true, default: '', maxlength: 120 },
    diet: { type: String, enum: ITEM_DIETS, default: 'veg' },
  },
  { _id: false }
);

const menuChangeSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    meal: { type: String, trim: true, default: 'all' },
    from: { type: String, trim: true, default: '', maxlength: 500 },
    to: { type: String, trim: true, default: '', maxlength: 500 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const dailyMenuSchema = new mongoose.Schema(
  {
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
      index: true,
    },
    meals: {
      breakfast: { type: [menuItemSchema], default: [] },
      lunch: { type: [menuItemSchema], default: [] },
      snacks: { type: [menuItemSchema], default: [] },
      dinner: { type: [menuItemSchema], default: [] },
    },
    publishedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    version: {
      type: Number,
      default: 1,
    },
    changes: {
      type: [menuChangeSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

dailyMenuSchema.plugin(softDeletePlugin);

dailyMenuSchema.index(
  { messId: 1, date: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const DailyMenu = mongoose.model('DailyMenu', dailyMenuSchema);

module.exports = {
  DailyMenu,
  MEAL_NAMES,
  ITEM_DIETS,
};
