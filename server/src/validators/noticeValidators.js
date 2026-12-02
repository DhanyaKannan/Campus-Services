const { z } = require('zod');
const {
  NOTICE_TYPES,
  NOTICE_PRIORITIES,
  NOTICE_AUDIENCE_ROLES,
} = require('../models/Notice');
const { HOSTEL_TYPES } = require('../models/HostelBlock');
const { ACADEMIC_LEVELS } = require('../models/HostelAllocation');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const audienceSchema = z
  .object({
    roles: z.array(z.enum(NOTICE_AUDIENCE_ROLES)).optional().default(['student']),
    hostelTypes: z.array(z.enum(HOSTEL_TYPES)).optional().default([]),
    blockIds: z.array(objectIdSchema).optional().default([]),
    levels: z.array(z.enum(ACADEMIC_LEVELS)).optional().default([]),
  })
  .optional()
  .default({ roles: ['student'], hostelTypes: [], blockIds: [], levels: [] });

const createNoticeSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
  body: z.string().trim().min(3, 'Body must be at least 3 characters').max(4000),
  titleTa: z.string().trim().max(160).optional().default(''),
  bodyTa: z.string().trim().max(4000).optional().default(''),
  type: z.enum(NOTICE_TYPES).optional().default('general'),
  audience: audienceSchema,
  startsOn: z.coerce.date().nullable().optional().default(null),
  endsOn: z.coerce.date().nullable().optional().default(null),
  priority: z.enum(NOTICE_PRIORITIES).optional().default('normal'),
  pinned: z.boolean().optional().default(false),
  requiresAcknowledgement: z.boolean().optional().default(false),
  publishAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().nullable().optional().default(null),
  sendEmail: z.boolean().optional().default(true),
});

const updateNoticeSchema = createNoticeSchema.partial();

const previewAudienceSchema = z.object({
  audience: audienceSchema,
});

const listNoticesQuerySchema = z.object({
  type: z.enum(NOTICE_TYPES).optional(),
  priority: z.enum(NOTICE_PRIORITIES).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

module.exports = {
  idParamSchema,
  createNoticeSchema,
  updateNoticeSchema,
  previewAudienceSchema,
  listNoticesQuerySchema,
};
