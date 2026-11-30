const { z } = require('zod');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password is too long')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one digit')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

// Strict schema rejects any unexpected field such as "role"
const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    email: z.string().trim().email('Valid email address is required').toLowerCase(),
    password: passwordSchema,
    hostelBlock: z.string().trim().max(40).optional().default(''),
    phone: z.string().trim().max(30).optional().default(''),
  })
  .strict();

const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, 'Verification token is required'),
});

const resendVerificationSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, 'Reset token is required'),
  password: passwordSchema,
});

module.exports = {
  passwordSchema,
  registerSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
