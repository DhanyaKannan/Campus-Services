const { z } = require('zod');
const { env } = require('../config/env');
const { FOOD_SOURCES, DIETARY_TYPES, FOOD_POST_STATUSES } = require('../models/FoodPost');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const createFoodPostSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160),
    source: z.enum(FOOD_SOURCES),
    itemsDescription: z
      .string()
      .trim()
      .min(3, 'Items description must be at least 3 characters')
      .max(2000),
    dietaryType: z.enum(DIETARY_TYPES),
    totalPortions: z.coerce.number().int().min(1, 'Must have at least 1 portion').max(2000),
    pickupLocation: z.string().trim().min(2, 'Pickup location is required').max(200),
    contactPhone: z.string().trim().min(5, 'Contact phone is required').max(30),
    cookedAt: z.coerce.date(),
    safeUntil: z.coerce.date(),
  })
  .superRefine((data, ctx) => {
    if (data.safeUntil <= data.cookedAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['safeUntil'],
        message: 'safeUntil must be after cookedAt',
      });
    }

    const maxSafeMs = env.MAX_SAFE_HOURS * 60 * 60 * 1000;
    if (data.safeUntil.getTime() - data.cookedAt.getTime() > maxSafeMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['safeUntil'],
        message: `safeUntil cannot be more than ${env.MAX_SAFE_HOURS} hours after cookedAt`,
      });
    }

    if (data.safeUntil <= new Date()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['safeUntil'],
        message: 'safeUntil must be in the future',
      });
    }
  });

const listFoodPostsQuerySchema = z.object({
  dietaryType: z.enum(DIETARY_TYPES).optional(),
  source: z.enum(FOOD_SOURCES).optional(),
  status: z.enum(FOOD_POST_STATUSES).optional(),
  mine: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  includeExpired: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const claimFoodSchema = z.object({
  portions: z.coerce
    .number()
    .int()
    .min(1, 'Must claim at least 1 portion')
    .max(env.MAX_PORTIONS_PER_CLAIM, `Maximum ${env.MAX_PORTIONS_PER_CLAIM} portions per claim`),
  acknowledgedDisclaimer: z.literal(true, {
    errorMap: () => ({
      message: 'You must acknowledge the food safety disclaimer before claiming',
    }),
  }),
});

const verifyPickupSchema = z.object({
  pickupCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, 'Pickup code must be 6 uppercase alphanumeric characters'),
});

const takedownSchema = z.object({
  reason: z.string().trim().min(3, 'Takedown reason is required').max(500),
});

module.exports = {
  idParamSchema,
  createFoodPostSchema,
  listFoodPostsQuerySchema,
  claimFoodSchema,
  verifyPickupSchema,
  takedownSchema,
};
