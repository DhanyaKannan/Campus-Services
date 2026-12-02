const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const FEE_ITEM_TYPES = ['hostel_fee', 'breakage_deposit'];

const feeItemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: FEE_ITEM_TYPES,
      required: true,
    },
    amountDue: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    amountPaid: {
      type: Number,
      required: true,
      min: 0,
    },
    paidOn: {
      type: Date,
      required: true,
    },
    receiptNo: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    importBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeImportBatch',
      default: null,
    },
  },
  { _id: true }
);

const studentFeeRecordSchema = new mongoose.Schema(
  {
    rollNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
      index: true,
    },
    academicYear: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
      index: true,
    },
    allocationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostelAllocation',
      default: null,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    items: {
      type: [feeItemSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

studentFeeRecordSchema.plugin(softDeletePlugin);

studentFeeRecordSchema.index(
  { rollNumber: 1, academicYear: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const StudentFeeRecord = mongoose.model('StudentFeeRecord', studentFeeRecordSchema);

module.exports = {
  StudentFeeRecord,
  FEE_ITEM_TYPES,
};
