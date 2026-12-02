const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const importErrorSchema = new mongoose.Schema(
  {
    row: { type: Number, required: true },
    rollNumber: { type: String, default: '' },
    message: { type: String, required: true },
  },
  { _id: false }
);

const allocationImportSchema = new mongoose.Schema(
  {
    academicYear: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    fileName: {
      type: String,
      trim: true,
      default: 'allocations.csv',
      maxlength: 160,
    },
    importedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    totalRows: { type: Number, default: 0 },
    createdCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    linkedUsersCount: { type: Number, default: 0 },
    errorCount: { type: Number, default: 0 },
    rowErrors: {
      type: [importErrorSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

allocationImportSchema.plugin(softDeletePlugin);

const AllocationImport = mongoose.model('AllocationImport', allocationImportSchema);

module.exports = {
  AllocationImport,
};
