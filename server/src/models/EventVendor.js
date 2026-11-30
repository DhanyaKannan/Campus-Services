const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const VENDOR_CATEGORIES = [
  'Sound and Lighting',
  'Stage and Tent/Decor',
  'Catering and Equipment',
  'Photography and AV',
  'Logistics/Other',
];

const eventVendorSchema = new mongoose.Schema(
  {
    businessName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      enum: VENDOR_CATEGORIES,
      required: true,
      index: true,
    },
    contactPerson: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    priceRange: {
      type: String,
      trim: true,
      default: '',
      maxlength: 120,
    },
    campusTags: {
      type: [String],
      default: [],
    },
    consentGiven: {
      type: Boolean,
      default: false,
      index: true,
    },
    consentRecordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

eventVendorSchema.plugin(softDeletePlugin);

const EventVendor = mongoose.model('EventVendor', eventVendorSchema);

module.exports = {
  EventVendor,
  VENDOR_CATEGORIES,
};
