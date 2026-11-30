const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');

const CONTACT_REQUEST_STATUSES = ['pending', 'accepted', 'declined'];

const contactRequestSchema = new mongoose.Schema(
  {
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    toFreelancer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FreelancerProfile',
      required: true,
      index: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: CONTACT_REQUEST_STATUSES,
      default: 'pending',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

contactRequestSchema.plugin(softDeletePlugin);

const ContactRequest = mongoose.model('ContactRequest', contactRequestSchema);

module.exports = {
  ContactRequest,
  CONTACT_REQUEST_STATUSES,
};
