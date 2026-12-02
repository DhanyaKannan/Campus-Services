const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { ACADEMIC_LEVELS } = require('./HostelAllocation');

const feeStructureSchema = new mongoose.Schema(
  {
    academicYear: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
      index: true,
    },
    level: {
      type: String,
      enum: ACADEMIC_LEVELS,
      required: true,
      index: true,
    },
    roomType: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      default: 'standard',
      maxlength: 40,
    },
    hostelFee: {
      type: Number,
      required: true,
      min: 0,
    },
    breakageDeposit: {
      type: Number,
      required: true,
      min: 0,
    },
    notes: {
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

feeStructureSchema.plugin(softDeletePlugin);

feeStructureSchema.index(
  { academicYear: 1, level: 1, roomType: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const FeeStructure = mongoose.model('FeeStructure', feeStructureSchema);

module.exports = {
  FeeStructure,
};
