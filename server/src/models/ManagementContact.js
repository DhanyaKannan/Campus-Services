const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const managementContactSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    name: {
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
    office: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    order: {
      type: Number,
      default: 0,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

managementContactSchema.plugin(softDeletePlugin);

const ManagementContact = mongoose.model('ManagementContact', managementContactSchema);

module.exports = ManagementContact;
