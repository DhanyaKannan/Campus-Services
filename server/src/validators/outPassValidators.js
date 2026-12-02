const { z } = require('zod');
const { OUTPASS_STATUSES, MOVEMENT_METHODS } = require('../models/OutPass');
const { ACADEMIC_LEVELS } = require('../models/HostelAllocation');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const createOutPassSchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  reasonCategory: z.string().trim().min(1, 'Reason category is required').max(80),
  reasonNote: z.string().trim().max(500).optional().default(''),
});

const generateDirectOutPassSchema = z
  .object({
    studentId: objectIdSchema.optional(),
    rollNumber: z.string().trim().min(2).max(40).optional(),
    from: z.coerce.date(),
    to: z.coerce.date(),
    reasonCategory: z.string().trim().min(1, 'Reason category is required').max(80),
    reasonNote: z.string().trim().max(500).optional().default(''),
  })
  .refine((v) => Boolean(v.studentId || v.rollNumber), {
    message: 'Either studentId or rollNumber is required',
  });

const requestExtensionSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date(),
  note: z.string().trim().max(500).optional().default(''),
});

const decideOutPassSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional().default(''),
});

const listRegisterQuerySchema = z.object({
  status: z.enum(OUTPASS_STATUSES).optional(),
  blockId: objectIdSchema.optional(),
  level: z.enum(ACADEMIC_LEVELS).optional(),
  search: z.string().trim().max(120).optional(),
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional(),
  overdue: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  pending: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const gateVerifySchema = z
  .object({
    passId: objectIdSchema.optional(),
    rollNumber: z.string().trim().min(2).max(40).optional(),
    code: z.string().trim().regex(/^\d{6}$/, '6-digit verification code is required'),
  })
  .refine((v) => Boolean(v.passId || v.rollNumber), {
    message: 'Either passId or rollNumber is required',
  });

const gateOutSchema = z.object({
  passId: objectIdSchema,
  code: z.string().trim().regex(/^\d{6}$/, '6-digit verification code is required'),
  method: z.enum(MOVEMENT_METHODS).optional().default('code'),
  note: z.string().trim().max(500).optional().default(''),
});

const gateInSchema = z.object({
  passId: objectIdSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be 6 digits')
    .optional(),
  method: z.enum(MOVEMENT_METHODS).optional().default('code'),
  note: z.string().trim().max(500).optional().default(''),
});

module.exports = {
  idParamSchema,
  createOutPassSchema,
  generateDirectOutPassSchema,
  requestExtensionSchema,
  decideOutPassSchema,
  listRegisterQuerySchema,
  gateVerifySchema,
  gateOutSchema,
  gateInSchema,
};
