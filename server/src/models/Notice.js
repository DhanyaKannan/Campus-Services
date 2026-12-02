const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { HOSTEL_TYPES } = require('./HostelBlock');
const { ACADEMIC_LEVELS } = require('./HostelAllocation');

const NOTICE_TYPES = ['general', 'holiday', 'event', 'mess', 'urgent'];
const NOTICE_PRIORITIES = ['normal', 'important', 'urgent'];
const NOTICE_AUDIENCE_ROLES = ['student', 'warden', 'staff', 'admin'];

const noticeAudienceSchema = new mongoose.Schema(
  {
    roles: {
      type: [{ type: String, enum: NOTICE_AUDIENCE_ROLES }],
      default: () => ['student'],
    },
    hostelTypes: {
      type: [{ type: String, enum: HOSTEL_TYPES }],
      default: [],
    },
    blockIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'HostelBlock' }],
      default: [],
    },
    levels: {
      type: [{ type: String, enum: ACADEMIC_LEVELS }],
      default: [],
    },
  },
  { _id: false }
);

const noticeSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    titleTa: {
      type: String,
      trim: true,
      default: '',
      maxlength: 160,
    },
    bodyTa: {
      type: String,
      trim: true,
      default: '',
      maxlength: 4000,
    },
    type: {
      type: String,
      enum: NOTICE_TYPES,
      default: 'general',
      index: true,
    },
    audience: {
      type: noticeAudienceSchema,
      default: () => ({ roles: ['student'], hostelTypes: [], blockIds: [], levels: [] }),
    },
    startsOn: {
      type: Date,
      default: null,
      index: true,
    },
    endsOn: {
      type: Date,
      default: null,
    },
    priority: {
      type: String,
      enum: NOTICE_PRIORITIES,
      default: 'normal',
      index: true,
    },
    pinned: {
      type: Boolean,
      default: false,
      index: true,
    },
    requiresAcknowledgement: {
      type: Boolean,
      default: false,
    },
    publishAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    emailSentCount: {
      type: Number,
      default: 0,
    },
    emailBatchesCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

noticeSchema.plugin(softDeletePlugin);

noticeSchema.index({ publishAt: -1, expiresAt: 1 });

const Notice = mongoose.model('Notice', noticeSchema);

module.exports = {
  Notice,
  NOTICE_TYPES,
  NOTICE_PRIORITIES,
  NOTICE_AUDIENCE_ROLES,
};
