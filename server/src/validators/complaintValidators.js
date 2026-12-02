const { z } = require('zod');
const {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
} = require('../models/Complaint');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const fileIdParamSchema = z.object({
  fileId: z.string().trim().min(1, 'File ID is required'),
});

const confirmDuplicateBoolean = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (val === true) return true;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    return false;
  });

const createComplaintSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
  category: z.enum(COMPLAINT_CATEGORIES),
  hostelBlock: z.string().trim().max(60).optional(),
  roomNumber: z.string().trim().max(40).optional(),
  priority: z.enum(COMPLAINT_PRIORITIES).optional().default('medium'),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000),
  confirmDuplicate: confirmDuplicateBoolean,
});

const listComplaintsQuerySchema = z.object({
  status: z.enum(COMPLAINT_STATUSES).optional(),
  priority: z.enum(COMPLAINT_PRIORITIES).optional(),
  block: z.string().trim().max(60).optional(),
  category: z.enum(COMPLAINT_CATEGORIES).optional(),
  overdue: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  stale: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const assignComplaintSchema = z.object({
  workerId: objectIdSchema,
  note: z.string().trim().max(500).optional().default(''),
});

const acknowledgeComplaintSchema = z.object({
  note: z.string().trim().max(500).optional().default(''),
});

const updateStatusSchema = z.object({
  status: z.enum(COMPLAINT_STATUSES),
  note: z.string().trim().max(500).optional().default(''),
});

const confirmResolutionSchema = z.object({
  note: z.string().trim().max(500).optional().default(''),
});

const reopenComplaintSchema = z.object({
  note: z.string().trim().max(500).optional().default(''),
});

const rateComplaintSchema = z.object({
  stars: z.coerce.number().int().min(1, 'Rating must be 1 to 5').max(5, 'Rating must be 1 to 5'),
  comment: z.string().trim().max(500).optional().default(''),
});

module.exports = {
  idParamSchema,
  fileIdParamSchema,
  createComplaintSchema,
  listComplaintsQuerySchema,
  assignComplaintSchema,
  acknowledgeComplaintSchema,
  updateStatusSchema,
  confirmResolutionSchema,
  reopenComplaintSchema,
  rateComplaintSchema,
};
