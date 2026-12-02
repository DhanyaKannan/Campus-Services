const { z } = require('zod');
const { HOSTEL_TYPES } = require('../models/HostelBlock');
const { MEAL_NAMES, ITEM_DIETS } = require('../models/DailyMenu');
const { RATING_VALUES } = require('../models/MealRating');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const createMessSchema = z.object({
  name: z.string().trim().min(2, 'Mess name is required').max(80),
  hostelTypes: z.array(z.enum(HOSTEL_TYPES)).min(1, 'At least one hostel type is required'),
  blockIds: z.array(objectIdSchema).optional().default([]),
  active: z.boolean().optional().default(true),
});

const updateMessSchema = createMessSchema.partial();

const menuItemSchema = z.object({
  itemName: z.string().trim().min(1, 'Item name is required').max(120),
  itemNameTa: z.string().trim().max(120).optional().default(''),
  diet: z.enum(ITEM_DIETS).optional().default('veg'),
});

const upsertDailyMenuSchema = z.object({
  messId: objectIdSchema,
  date: dateStringSchema,
  meals: z.object({
    breakfast: z.array(menuItemSchema).optional().default([]),
    lunch: z.array(menuItemSchema).optional().default([]),
    snacks: z.array(menuItemSchema).optional().default([]),
    dinner: z.array(menuItemSchema).optional().default([]),
  }),
  reason: z.string().trim().max(500).optional().default(''),
});

const copyLastWeekSchema = z
  .object({
    messId: objectIdSchema,
    startDate: dateStringSchema,
    endDate: dateStringSchema,
    overwrite: z.boolean().optional().default(false),
    reason: z.string().trim().max(500).optional().default(''),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: 'endDate must be on or after startDate',
  });

const listMenusQuerySchema = z.object({
  messId: objectIdSchema.optional(),
  startDate: dateStringSchema.optional(),
  endDate: dateStringSchema.optional(),
});

const rateMealSchema = z.object({
  meal: z.enum(MEAL_NAMES),
  rating: z.enum(RATING_VALUES),
  comment: z.string().trim().max(300).optional().default(''),
});

module.exports = {
  idParamSchema,
  createMessSchema,
  updateMessSchema,
  upsertDailyMenuSchema,
  copyLastWeekSchema,
  listMenusQuerySchema,
  rateMealSchema,
};
