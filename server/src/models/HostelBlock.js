const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const HOSTEL_TYPES = ['boys', 'girls'];

const geofenceSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    radiusMeters: { type: Number, required: true, min: 10, max: 5000 },
  },
  { _id: false }
);

const hostelBlockSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    hostelType: {
      type: String,
      enum: HOSTEL_TYPES,
      required: true,
      index: true,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    geofence: {
      type: geofenceSchema,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

hostelBlockSchema.plugin(softDeletePlugin);

hostelBlockSchema.index(
  { name: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const HostelBlock = mongoose.model('HostelBlock', hostelBlockSchema);

module.exports = {
  HostelBlock,
  HOSTEL_TYPES,
};
