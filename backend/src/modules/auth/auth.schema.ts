import { z } from 'zod';

const passwordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must be at most 128 characters long')
  .refine((val) => /[A-Za-z]/.test(val) && /\d/.test(val), {
    message: 'Password must contain at least one letter and one number',
  });

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address')
  .max(254, 'Email address is too long');

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{10,16}$/, 'Please provide a valid phone number (10–15 digits)');

export const registerSchema = z
  .object({
    fullName: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name must be at most 120 characters'),
    email: emailSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    phone: phoneSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    password: passwordSchema,
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Terms of Service and Privacy Notice to continue' }),
    }),
    termsVersion: z.string().trim().min(1).optional(),
    privacyVersion: z.string().trim().min(1).optional(),
    preferredLanguage: z.enum(['en', 'mr']).default('en'),
  })
  .refine((data) => Boolean(data.email || data.phone), {
    message: 'Provide at least an email address or phone number',
    path: ['email'],
  });

export const loginSchema = z.object({
  identifier: z
    .string({ required_error: 'Email or phone number is required' })
    .trim()
    .min(3, 'Enter your email address or phone number')
    .max(254),
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required').max(128),
});

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(1).optional(),
  })
  .optional()
  .default({});

export const verifyEmailSchema = z.object({
  token: z.string({ required_error: 'Verification token is required' }).trim().min(16, 'Invalid verification token'),
});

export const resendVerificationSchema = z
  .object({
    email: emailSchema.optional(),
  })
  .optional()
  .default({});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string({ required_error: 'Reset token is required' }).trim().min(16, 'Invalid reset token'),
  newPassword: passwordSchema,
});

export const acceptTermsSchema = z.object({
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'You must explicitly accept the Terms of Service and Privacy Notice' }),
  }),
  termsVersion: z.string().trim().min(1).optional(),
  privacyVersion: z.string().trim().min(1).optional(),
});

export const onboardingFarmSchema = z.object({
  farmName: z
    .string({ required_error: 'Farm name is required' })
    .trim()
    .min(2, 'Farm name must be at least 2 characters')
    .max(120, 'Farm name must be at most 120 characters'),
  location: z
    .string({ required_error: 'Farm location is required' })
    .trim()
    .min(2, 'Location must be at least 2 characters')
    .max(200, 'Location must be at most 200 characters'),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  initialShed: z
    .object({
      name: z.string().trim().min(1, 'Shed name is required').max(80),
      capacity: z.coerce
        .number({ invalid_type_error: 'Capacity must be a number' })
        .int('Capacity must be a whole number')
        .positive('Capacity must be greater than zero')
        .max(1_000_000, 'Capacity looks unreasonably high'),
    })
    .optional(),
});

export const onboardingShedSchema = z.object({
  name: z.string({ required_error: 'Shed name is required' }).trim().min(1, 'Shed name is required').max(80),
  capacity: z.coerce
    .number({ invalid_type_error: 'Capacity must be a number' })
    .int('Capacity must be a whole number')
    .positive('Capacity must be greater than zero')
    .max(1_000_000, 'Capacity looks unreasonably high'),
});

export const createInvitationSchema = z.object({
  email: emailSchema,
  role: z.enum(['Manager', 'Worker', 'Advisor']),
  advisorExpiresAt: z
    .string()
    .datetime({ message: 'Advisor expiry must be a valid ISO date-time string' })
    .optional(),
});

export const acceptInvitationSchema = z.object({
  token: z.string({ required_error: 'Invitation token is required' }).trim().min(16, 'Invalid invitation token'),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  phone: phoneSchema.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  password: passwordSchema.optional(),
  acceptTerms: z.boolean().optional(),
  preferredLanguage: z.enum(['en', 'mr']).default('en'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type OnboardingFarmInput = z.infer<typeof onboardingFarmSchema>;
export type OnboardingShedInput = z.infer<typeof onboardingShedSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
