const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { HOSTEL_TYPES } = require('./HostelBlock');

const ACADEMIC_LEVELS = ['UG', 'PG'];

const hostelAllocationSchema = new mongoose.Schema(
  {
    rollNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    level: {
      type: String,
      enum: ACADEMIC_LEVELS,
      required: true,
      index: true,
    },
    course: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    hostelType: {
      type: String,
      enum: HOSTEL_TYPES,
      required: true,
      index: true,
    },
    blockId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostelBlock',
      required: true,
      index: true,
    },
    roomNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    roomType: {
      type: String,
      trim: true,
      default: 'standard',
      maxlength: 60,
    },
    academicYear: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

hostelAllocationSchema.plugin(softDeletePlugin);

hostelAllocationSchema.index(
  { rollNumber: 1, academicYear: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);
hostelAllocationSchema.index({ blockId: 1, level: 1, active: 1 });

const HostelAllocation = mongoose.model('HostelAllocation', hostelAllocationSchema);

module.exports = {
  HostelAllocation,
  ACADEMIC_LEVELS,
};
