const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const feeImportErrorSchema = new mongoose.Schema(
  {
    row: { type: Number, required: true },
    rollNumber: { type: String, default: '' },
    message: { type: String, required: true },
  },
  { _id: false }
);

const feeImportBatchSchema = new mongoose.Schema(
  {
    fileName: {
      type: String,
      trim: true,
      default: 'fees.csv',
      maxlength: 160,
    },
    importedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    totalRows: { type: Number, default: 0 },
    recordedCount: { type: Number, default: 0 },
    skippedDuplicateCount: { type: Number, default: 0 },
    errorCount: { type: Number, default: 0 },
    rowErrors: {
      type: [feeImportErrorSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

feeImportBatchSchema.plugin(softDeletePlugin);

const FeeImportBatch = mongoose.model('FeeImportBatch', feeImportBatchSchema);

module.exports = {
  FeeImportBatch,
};
