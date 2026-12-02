const mongoose = require('mongoose');
const softDeletePlugin = require('../utils/softDeletePlugin');
const { HOSTEL_TYPES } = require('./HostelBlock');

const DEFAULT_COMPLAINT_SLA = Object.freeze({
  urgent: { ackMinutes: 30, resolveHours: 4 },
  high: { ackMinutes: 240, resolveHours: 24 },
  medium: { ackMinutes: 720, resolveHours: 72 },
  low: { ackMinutes: 1440, resolveHours: 168 },
});

const DEFAULT_REASON_CATEGORIES = Object.freeze([
  'Home Visit',
  'Medical',
  'Academic / Exam',
  'Personal Errand',
  'Family Event',
  'Other',
]);

const DEFAULT_OUTPASS_SETTINGS = Object.freeze({
  boys: {
    allowedStart: '06:00',
    allowedEnd: '21:00',
    maxHoursPerPass: 12,
    maxPassesPerWeek: 4,
    reasonCategories: [...DEFAULT_REASON_CATEGORIES],
    maxExtensions: 2,
    extensionWindowMinutes: 30,
    approvalEscalationMinutes: {
      backupAfter: 10,
      adminAfter: 30,
    },
  },
  girls: {
    allowedStart: '07:00',
    allowedEnd: '19:30',
    maxHoursPerPass: 8,
    maxPassesPerWeek: 2,
    reasonCategories: [...DEFAULT_REASON_CATEGORIES],
    maxExtensions: 2,
    extensionWindowMinutes: 30,
    approvalEscalationMinutes: {
      backupAfter: 10,
      adminAfter: 30,
    },
  },
});

const prioritySlaSchema = new mongoose.Schema(
  {
    ackMinutes: { type: Number, required: true, min: 1, max: 10080 },
    resolveHours: { type: Number, required: true, min: 1, max: 720 },
  },
  { _id: false }
);

const outPassSettingsSchema = new mongoose.Schema(
  {
    allowedStart: { type: String, trim: true, default: '06:00' },
    allowedEnd: { type: String, trim: true, default: '21:00' },
    maxHoursPerPass: { type: Number, min: 1, max: 168, default: 12 },
    maxPassesPerWeek: { type: Number, min: 1, max: 30, default: 4 },
    reasonCategories: {
      type: [String],
      default: () => [...DEFAULT_REASON_CATEGORIES],
    },
    maxExtensions: { type: Number, min: 0, max: 10, default: 2 },
    extensionWindowMinutes: { type: Number, min: 5, max: 240, default: 30 },
    approvalEscalationMinutes: {
      backupAfter: { type: Number, min: 1, max: 720, default: 10 },
      adminAfter: { type: Number, min: 2, max: 1440, default: 30 },
    },
  },
  { _id: false }
);

const hostelSettingsSchema = new mongoose.Schema(
  {
    hostelType: {
      type: String,
      enum: HOSTEL_TYPES,
      required: true,
    },
    complaintSla: {
      urgent: {
        type: prioritySlaSchema,
        default: () => ({ ...DEFAULT_COMPLAINT_SLA.urgent }),
      },
      high: {
        type: prioritySlaSchema,
        default: () => ({ ...DEFAULT_COMPLAINT_SLA.high }),
      },
      medium: {
        type: prioritySlaSchema,
        default: () => ({ ...DEFAULT_COMPLAINT_SLA.medium }),
      },
      low: {
        type: prioritySlaSchema,
        default: () => ({ ...DEFAULT_COMPLAINT_SLA.low }),
      },
    },
    outPass: {
      type: outPassSettingsSchema,
      default: () => ({ ...DEFAULT_OUTPASS_SETTINGS.boys }),
    },
  },
  {
    timestamps: true,
  }
);

hostelSettingsSchema.plugin(softDeletePlugin);

hostelSettingsSchema.index(
  { hostelType: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  }
);

const HostelSettings = mongoose.model('HostelSettings', hostelSettingsSchema);

function mergeWithDefaultSla(doc) {
  const sla = doc?.complaintSla || {};
  return {
    urgent: { ...DEFAULT_COMPLAINT_SLA.urgent, ...(sla.urgent || {}) },
    high: { ...DEFAULT_COMPLAINT_SLA.high, ...(sla.high || {}) },
    medium: { ...DEFAULT_COMPLAINT_SLA.medium, ...(sla.medium || {}) },
    low: { ...DEFAULT_COMPLAINT_SLA.low, ...(sla.low || {}) },
  };
}

function mergeWithDefaultOutPass(doc, hostelType = 'boys') {
  const base = DEFAULT_OUTPASS_SETTINGS[hostelType] || DEFAULT_OUTPASS_SETTINGS.boys;
  const saved = doc?.outPass || {};
  return {
    allowedStart: saved.allowedStart || base.allowedStart,
    allowedEnd: saved.allowedEnd || base.allowedEnd,
    maxHoursPerPass: saved.maxHoursPerPass ?? base.maxHoursPerPass,
    maxPassesPerWeek: saved.maxPassesPerWeek ?? base.maxPassesPerWeek,
    reasonCategories:
      Array.isArray(saved.reasonCategories) && saved.reasonCategories.length > 0
        ? saved.reasonCategories
        : [...base.reasonCategories],
    maxExtensions: saved.maxExtensions ?? base.maxExtensions,
    extensionWindowMinutes: saved.extensionWindowMinutes ?? base.extensionWindowMinutes,
    approvalEscalationMinutes: {
      backupAfter:
        saved.approvalEscalationMinutes?.backupAfter ?? base.approvalEscalationMinutes.backupAfter,
      adminAfter:
        saved.approvalEscalationMinutes?.adminAfter ?? base.approvalEscalationMinutes.adminAfter,
    },
  };
}

/**
 * Returns effective settings for a hostelType, falling back to code defaults when no DB record exists.
 */
async function getHostelSettings(hostelType) {
  const normalizedType = HOSTEL_TYPES.includes(hostelType) ? hostelType : 'boys';

  if (!HOSTEL_TYPES.includes(hostelType)) {
    return {
      hostelType: normalizedType,
      complaintSla: mergeWithDefaultSla(null),
      outPass: mergeWithDefaultOutPass(null, normalizedType),
      isDefault: true,
    };
  }

  const existing = await HostelSettings.findOne({ hostelType: normalizedType }).lean();
  if (!existing) {
    return {
      hostelType: normalizedType,
      complaintSla: mergeWithDefaultSla(null),
      outPass: mergeWithDefaultOutPass(null, normalizedType),
      isDefault: true,
    };
  }

  return {
    ...existing,
    complaintSla: mergeWithDefaultSla(existing),
    outPass: mergeWithDefaultOutPass(existing, normalizedType),
    isDefault: false,
  };
}

module.exports = {
  HostelSettings,
  DEFAULT_COMPLAINT_SLA,
  DEFAULT_OUTPASS_SETTINGS,
  DEFAULT_REASON_CATEGORIES,
  mergeWithDefaultSla,
  mergeWithDefaultOutPass,
  getHostelSettings,
};
