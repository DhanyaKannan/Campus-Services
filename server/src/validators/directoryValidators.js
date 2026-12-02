const { z } = require('zod');
const { ROLES } = require('../models/User');
const { WORKER_TRADES, WORKER_AVAILABILITY } = require('../models/MaintenanceWorker');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const changeRoleSchema = z.object({
  role: z.enum(ROLES),
  hostelBlock: z.string().trim().max(40).optional(),
  hostelBlocks: z.array(z.string().trim().min(1).max(40)).optional(),
  canPostNotices: z.boolean().optional(),
  messId: objectIdSchema.nullable().optional(),
});

const changeStatusSchema = z.object({
  isActive: z.boolean(),
});

const listUsersQuerySchema = z.object({
  role: z.enum(ROLES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  targetModel: z.string().trim().max(80).optional(),
  actorRole: z.string().trim().max(40).optional(),
  actorId: objectIdSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const managementContactCreateSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(120),
  name: z.string().trim().min(2, 'Name is required').max(120),
  phone: z.string().trim().min(5, 'Phone is required').max(30),
  office: z.string().trim().min(2, 'Office is required').max(160),
  order: z.coerce.number().int().min(0).default(0),
});

const managementContactUpdateSchema = managementContactCreateSchema.partial();

const listContactsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const maintenanceWorkerCreateSchema = z.object({
  trade: z.enum(WORKER_TRADES),
  name: z.string().trim().min(2, 'Name is required').max(120),
  phone: z.string().trim().min(5, 'Phone is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().default(''),
  specialties: z.array(z.string().trim().min(1).max(80)).optional().default([]),
  rateNotes: z.string().trim().max(500).optional().default(''),
  availability: z.enum(WORKER_AVAILABILITY).optional().default('available'),
  consentGiven: z.boolean().default(false),
  previousCampusWorks: z.array(z.string().trim().min(1).max(160)).optional().default([]),
});

const maintenanceWorkerUpdateSchema = maintenanceWorkerCreateSchema.partial();

const verifyWorkerSchema = z.object({
  isVerified: z.boolean(),
});

const listWorkersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  trade: z.enum(WORKER_TRADES).optional(),
  availability: z.enum(WORKER_AVAILABILITY).optional(),
  verified: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  includeUnconsented: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

module.exports = {
  idParamSchema,
  changeRoleSchema,
  changeStatusSchema,
  listUsersQuerySchema,
  listAuditLogsQuerySchema,
  managementContactCreateSchema,
  managementContactUpdateSchema,
  listContactsQuerySchema,
  maintenanceWorkerCreateSchema,
  maintenanceWorkerUpdateSchema,
  verifyWorkerSchema,
  listWorkersQuerySchema,
};
