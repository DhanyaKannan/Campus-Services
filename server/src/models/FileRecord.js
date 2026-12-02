const mongoose = require('mongoose');

/**
 * Tracks stored private files across storage drivers ('local' or 'gridfs')
 * so GET /api/files/:fileId can enforce per-module authorization uniformly.
 */
const fileRecordSchema = new mongoose.Schema(
  {
    fileId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    driver: {
      type: String,
      enum: ['local', 'gridfs'],
      required: true,
    },
    storageKey: {
      type: String,
      required: true,
    },
    mime: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
    },
    module: {
      type: String,
      enum: ['complaint', 'food_post', 'user_profile'],
      required: true,
      index: true,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

const FileRecord = mongoose.model('FileRecord', fileRecordSchema);

module.exports = FileRecord;
