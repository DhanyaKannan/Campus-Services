const { z } = require('zod');
const { VENDOR_CATEGORIES } = require('../models/EventVendor');
const { FREELANCER_CATEGORIES } = require('../models/FreelancerProfile');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const requestIdParamSchema = z.object({
  requestId: objectIdSchema,
});

const vendorCreateSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required').max(160),
  category: z.enum(VENDOR_CATEGORIES),
  contactPerson: z.string().trim().min(2, 'Contact person is required').max(120),
  phone: z.string().trim().min(5, 'Phone is required').max(30),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')).default(''),
  priceRange: z.string().trim().max(120).optional().default(''),
  campusTags: z.array(z.string().trim().min(1).max(60)).optional().default([]),
  consentGiven: z.boolean().default(false),
});

const vendorUpdateSchema = vendorCreateSchema.partial();

const verifyFlagSchema = z.object({
  isVerified: z.boolean(),
});

const suspendFreelancerSchema = z.object({
  isSuspended: z.boolean(),
  reason: z.string().trim().max(500).optional().default(''),
});

const listVendorsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.enum(VENDOR_CATEGORIES).optional(),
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

const httpUrlSchema = z
  .string()
  .trim()
  .url('Portfolio URL must be a valid URL')
  .refine((u) => u.startsWith('http://') || u.startsWith('https://'), 'URL must use http or https');

const upsertFreelancerSchema = z.object({
  headline: z.string().trim().min(3, 'Headline must be at least 3 characters').max(160),
  category: z.enum(FREELANCER_CATEGORIES),
  skills: z.array(z.string().trim().min(1).max(60)).optional().default([]),
  portfolioUrls: z.array(httpUrlSchema).max(5).optional().default([]),
  pricingModel: z.string().trim().max(80).optional().default(''),
  rateNotes: z.string().trim().max(500).optional().default(''),
  isAvailable: z.boolean().optional().default(true),
  showPhone: z.boolean().optional().default(false),
});

const listFreelancersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.enum(FREELANCER_CATEGORIES).optional(),
  available: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  verified: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  includeSuspended: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const createContactRequestSchema = z.object({
  message: z.string().trim().min(5, 'Message must be at least 5 characters').max(1000),
});

const updateContactRequestStatusSchema = z.object({
  status: z.enum(['accepted', 'declined']),
});

module.exports = {
  idParamSchema,
  requestIdParamSchema,
  vendorCreateSchema,
  vendorUpdateSchema,
  verifyFlagSchema,
  suspendFreelancerSchema,
  listVendorsQuerySchema,
  upsertFreelancerSchema,
  listFreelancersQuerySchema,
  createContactRequestSchema,
  updateContactRequestStatusSchema,
};
