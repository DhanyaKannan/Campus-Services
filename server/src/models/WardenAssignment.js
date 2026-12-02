const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { ACADEMIC_LEVELS } = require('./HostelAllocation');

const WARDEN_ASSIGNMENT_ROLES = ['primary', 'backup'];

const wardenAssignmentSchema = new mongoose.Schema(
  {
    wardenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    blockIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'HostelBlock' }],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one hostel block is required',
      },
    },
    levels: {
      type: [{ type: String, enum: ACADEMIC_LEVELS }],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one academic level (UG or PG) is required',
      },
    },
    role: {
      type: String,
      enum: WARDEN_ASSIGNMENT_ROLES,
      required: true,
      default: 'primary',
    },
    onLeaveFrom: {
      type: Date,
      default: null,
    },
    onLeaveTo: {
      type: Date,
      default: null,
    },
    delegateToId: {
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

wardenAssignmentSchema.plugin(softDeletePlugin);

wardenAssignmentSchema.index({ blockIds: 1, role: 1 });
wardenAssignmentSchema.index({ levels: 1, role: 1 });

const WardenAssignment = mongoose.model('WardenAssignment', wardenAssignmentSchema);

module.exports = {
  WardenAssignment,
  WARDEN_ASSIGNMENT_ROLES,
};
