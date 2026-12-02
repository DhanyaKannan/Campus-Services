const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { HOSTEL_TYPES } = require('./HostelBlock');

const messSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    hostelTypes: {
      type: [{ type: String, enum: HOSTEL_TYPES }],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one hostelType is required',
      },
    },
    blockIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'HostelBlock' }],
      default: [],
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

messSchema.plugin(softDeletePlugin);

messSchema.index(
  { name: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const Mess = mongoose.model('Mess', messSchema);

module.exports = {
  Mess,
};
