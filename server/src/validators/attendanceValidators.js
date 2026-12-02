const { z } = require('zod');
const { ACADEMIC_LEVELS } = require('../models/HostelAllocation');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const openSessionSchema = z
  .object({
    blockId: objectIdSchema,
    level: z.enum([...ACADEMIC_LEVELS, '']).optional().default(''),
    windowStart: z.coerce.date(),
    windowEnd: z.coerce.date(),
  })
  .refine((d) => d.windowEnd > d.windowStart, {
    message: 'windowEnd must be after windowStart',
    path: ['windowEnd'],
  });

const markAttendanceSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, '6-digit session code is required'),
  method: z.enum(['qr', 'code']).optional().default('code'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  accuracyMeters: z.coerce.number().min(0).max(50000),
  geoConsent: z.literal(true, {
    errorMap: () => ({ message: 'Explicit location consent is required to mark attendance' }),
  }),
});

const overrideAttendanceSchema = z.object({
  studentId: objectIdSchema,
  status: z.enum(['present', 'absent', 'on_leave']),
  reason: z.string().trim().min(3, 'Override reason is required').max(500),
});

const listSessionsQuerySchema = z.object({
  blockId: objectIdSchema.optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  status: z.enum(['open', 'closed']).optional(),
});

const summaryQuerySchema = z.object({
  blockId: objectIdSchema.optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
});

module.exports = {
  idParamSchema,
  openSessionSchema,
  markAttendanceSchema,
  overrideAttendanceSchema,
  listSessionsQuerySchema,
  summaryQuerySchema,
};
