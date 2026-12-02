const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config();

/**
 * Boolean helper that parses string env vars strictly.
 */
const booleanFlag = (defaultValue = false) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return defaultValue;
      if (typeof val === 'boolean') return val;
      return val.toLowerCase() === 'true';
    });

/**
 * Parses Express trust proxy env values ('true', 'false', integer hop count, or subnet string).
 */
const trustProxySchema = z
  .string()
  .optional()
  .default('1')
  .transform((val) => {
    const trimmed = val.trim();
    const lower = trimmed.toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
    if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
    return trimmed;
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    TRUST_PROXY: trustProxySchema,
    COOKIE_SECURE: booleanFlag(false),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),

  ALLOWED_EMAIL_DOMAINS: z
    .string()
    .min(1, 'ALLOWED_EMAIL_DOMAINS is required')
    .transform((val) =>
      val
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean)
    ),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((val) =>
      val
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean)
    ),
  CLIENT_URL: z.string().url().default('http://localhost:3000'),

  STORAGE_DRIVER: z.enum(['local', 'gridfs']).default('local'),
  CURRENT_ACADEMIC_YEAR: z.string().trim().min(4).max(20).default('2026-2027'),
  MAX_NOTICE_EMAIL_RECIPIENTS: z.coerce.number().int().positive().default(200),
  MENU_PUBLISH_REMINDER_HOUR: z.coerce.number().int().min(0).max(23).default(18),
  GEOFENCE_DEFAULT_RADIUS_METERS: z.coerce.number().positive().default(150),
  GEOFENCE_MAX_ACCURACY_METERS: z.coerce.number().positive().default(100),
  CAMPUS_IP_RANGES: z
    .string()
    .optional()
    .default('')
    .transform((val) =>
      String(val || '')
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean)
    ),
  PAYMENT_PORTAL_URL: z.string().trim().optional().default(''),
  MAX_SAFE_HOURS: z.coerce.number().positive().default(4),
  MAX_PORTIONS_PER_CLAIM: z.coerce.number().int().positive().default(5),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanFlag(false),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('Campus Services <no-reply@college.edu>'),

  BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional(),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().optional(),
  BOOTSTRAP_ADMIN_NAME: z.string().default('Campus Administrator'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.COOKIE_SECURE !== true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be set to true when NODE_ENV=production',
      });
    }
  });

/**
 * Validates and parses environment variables.
 * Throws a readable error at startup if required configuration is missing or invalid.
 */
function loadEnv(overrides = {}) {
  const raw = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(raw);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  return parsed.data;
}

const env = loadEnv();

module.exports = {
  env,
  loadEnv,
};
