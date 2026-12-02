const { z } = require('zod');
const { HOSTEL_TYPES } = require('../models/HostelBlock');
const { ACADEMIC_LEVELS } = require('../models/HostelAllocation');
const { WARDEN_ASSIGNMENT_ROLES } = require('../models/WardenAssignment');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const hostelTypeParamSchema = z.object({
  hostelType: z.enum(HOSTEL_TYPES),
});

const geofenceSchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radiusMeters: z.coerce.number().min(10).max(5000),
  })
  .nullable()
  .optional();

const createBlockSchema = z.object({
  name: z.string().trim().min(2, 'Block name must be at least 2 characters').max(60),
  hostelType: z.enum(HOSTEL_TYPES),
  active: z.boolean().optional().default(true),
  geofence: geofenceSchema,
});

const updateBlockSchema = createBlockSchema.partial();

const listBlocksQuerySchema = z.object({
  hostelType: z.enum(HOSTEL_TYPES).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(60).optional(),
});

const createWardenAssignmentSchema = z.object({
  wardenId: objectIdSchema,
  blockIds: z.array(objectIdSchema).min(1, 'At least one block is required'),
  levels: z.array(z.enum(ACADEMIC_LEVELS)).min(1, 'At least one level (UG or PG) is required'),
  role: z.enum(WARDEN_ASSIGNMENT_ROLES).optional().default('primary'),
  onLeaveFrom: z.coerce.date().nullable().optional().default(null),
  onLeaveTo: z.coerce.date().nullable().optional().default(null),
  delegateToId: objectIdSchema.nullable().optional().default(null),
});

const updateWardenAssignmentSchema = createWardenAssignmentSchema.partial();

const listWardenAssignmentsQuerySchema = z.object({
  wardenId: objectIdSchema.optional(),
  role: z.enum(WARDEN_ASSIGNMENT_ROLES).optional(),
  level: z.enum(ACADEMIC_LEVELS).optional(),
  blockId: objectIdSchema.optional(),
});

const setWardenLeaveSchema = z.object({
  onLeave: z.boolean(),
  onLeaveFrom: z.coerce.date().nullable().optional().default(null),
  onLeaveTo: z.coerce.date().nullable().optional().default(null),
  delegateToId: objectIdSchema.nullable().optional().default(null),
});

const prioritySlaSchema = z.object({
  ackMinutes: z.coerce.number().int().min(1).max(10080),
  resolveHours: z.coerce.number().int().min(1).max(720),
});

const timeHhMmSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM 24-hour format');

const outPassSettingsSchema = z.object({
  allowedStart: timeHhMmSchema,
  allowedEnd: timeHhMmSchema,
  maxHoursPerPass: z.coerce.number().min(1).max(168),
  maxPassesPerWeek: z.coerce.number().int().min(1).max(30),
  reasonCategories: z.array(z.string().trim().min(1).max(80)).min(1),
  maxExtensions: z.coerce.number().int().min(0).max(10),
  extensionWindowMinutes: z.coerce.number().int().min(5).max(240),
  approvalEscalationMinutes: z
    .object({
      backupAfter: z.coerce.number().int().min(1).max(720),
      adminAfter: z.coerce.number().int().min(2).max(1440),
    })
    .refine((v) => v.adminAfter > v.backupAfter, {
      message: 'adminAfter must be greater than backupAfter',
    }),
});

const updateHostelSettingsSchema = z
  .object({
    complaintSla: z
      .object({
        urgent: prioritySlaSchema,
        high: prioritySlaSchema,
        medium: prioritySlaSchema,
        low: prioritySlaSchema,
      })
      .optional(),
    outPass: outPassSettingsSchema.optional(),
  })
  .refine((v) => Boolean(v.complaintSla || v.outPass), {
    message: 'Either complaintSla or outPass settings must be provided',
  });

const listAllocationsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  academicYear: z.string().trim().max(20).optional(),
  hostelType: z.enum(HOSTEL_TYPES).optional(),
  level: z.enum(ACADEMIC_LEVELS).optional(),
  blockId: objectIdSchema.optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  linked: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const csvImportBodySchema = z.object({
  csvText: z.string().optional().default(''),
  academicYear: z.string().trim().max(20).optional(),
  fileName: z.string().trim().max(160).optional(),
});

const manualLinkSchema = z
  .object({
    userId: objectIdSchema.optional(),
    email: z.string().trim().email().toLowerCase().optional(),
  })
  .refine((data) => Boolean(data.userId || data.email), {
    message: 'Either userId or email is required',
  });

const toggleAllocationActiveSchema = z.object({
  active: z.boolean(),
});

module.exports = {
  idParamSchema,
  hostelTypeParamSchema,
  createBlockSchema,
  updateBlockSchema,
  listBlocksQuerySchema,
  createWardenAssignmentSchema,
  updateWardenAssignmentSchema,
  listWardenAssignmentsQuerySchema,
  setWardenLeaveSchema,
  updateHostelSettingsSchema,
  listAllocationsQuerySchema,
  csvImportBodySchema,
  manualLinkSchema,
  toggleAllocationActiveSchema,
};
