const { z } = require('zod');
const { ACADEMIC_LEVELS } = require('../models/HostelAllocation');
const { FEE_ITEM_TYPES } = require('../models/StudentFeeRecord');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const createFeeStructureSchema = z.object({
  academicYear: z.string().trim().min(4).max(20),
  level: z.enum(ACADEMIC_LEVELS),
  roomType: z.string().trim().min(1).max(40).default('standard'),
  hostelFee: z.coerce.number().min(0),
  breakageDeposit: z.coerce.number().min(0),
  notes: z.string().trim().max(500).optional().default(''),
});

const updateFeeStructureSchema = createFeeStructureSchema.partial();

const csvImportBodySchema = z.object({
  csvText: z.string().max(1000000).optional(),
  fileName: z.string().trim().max(160).optional(),
});

const feeStatusEnum = z.enum(['paid', 'partial', 'unpaid']);

const listFeesQuerySchema = z.object({
  academicYear: z.string().trim().max(20).optional(),
  blockId: objectIdSchema.optional(),
  level: z.enum(ACADEMIC_LEVELS).optional(),
  hostelFeeStatus: feeStatusEnum.optional(),
  breakageStatus: feeStatusEnum.optional(),
  search: z.string().trim().max(120).optional(),
});

const sendRemindersSchema = z.object({
  studentIds: z.array(objectIdSchema).min(1, 'Select at least one student').max(200),
  academicYear: z.string().trim().max(20).optional(),
  message: z.string().trim().max(300).optional().default(''),
});

module.exports = {
  FEE_ITEM_TYPES,
  idParamSchema,
  createFeeStructureSchema,
  updateFeeStructureSchema,
  csvImportBodySchema,
  listFeesQuerySchema,
  sendRemindersSchema,
};
