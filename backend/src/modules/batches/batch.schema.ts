import { z } from 'zod';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

const dateStringSchema = z
  .string({ required_error: 'Placement date is required' })
  .trim()
  .regex(isoDatePattern, 'Placement date must be in YYYY-MM-DD format')
  .refine((val) => {
    const parsed = new Date(`${val}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
  }, 'Placement date is not a valid calendar date');

export const createBatchSchema = z.object({
  code: z
    .string({ required_error: 'Batch code is required' })
    .trim()
    .min(2, 'Batch code must be at least 2 characters')
    .max(50, 'Batch code must be at most 50 characters'),
  shedId: z.string({ required_error: 'Shed selection is required' }).uuid('Select a valid shed'),
  birdType: z.enum(['Broiler', 'Layer']),
  breed: z
    .string({ required_error: 'Breed is required' })
    .trim()
    .min(2, 'Breed must be at least 2 characters')
    .max(80),
  placementDate: dateStringSchema,
  targetHarvestDay: z.coerce
    .number({ invalid_type_error: 'Target harvest day must be a number' })
    .int('Target harvest day must be a whole number')
    .min(1, 'Target harvest day must be at least 1')
    .max(1000, 'Target harvest day cannot exceed 1000')
    .default(42),
  openingCount: z.coerce
    .number({ invalid_type_error: 'Opening bird count must be a number' })
    .int('Opening bird count must be a positive whole number')
    .positive('Opening bird count must be greater than zero')
    .max(1_000_000, 'Opening bird count exceeds maximum allowed limit'),
  status: z.enum(['planned', 'active']).default('active'),
  notes: z.string().trim().max(500).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const updateBatchSchema = z
  .object({
    code: z.string().trim().min(2).max(50).optional(),
    shedId: z.string().uuid('Select a valid shed').optional(),
    birdType: z.enum(['Broiler', 'Layer']).optional(),
    breed: z.string().trim().min(2).max(80).optional(),
    placementDate: dateStringSchema.optional(),
    targetHarvestDay: z.coerce.number().int().min(1).max(1000).optional(),
    openingCount: z.coerce.number().int().positive('Opening count must be a positive integer').max(1_000_000).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one batch field to update',
  });

export const transitionBatchSchema = z.object({
  nextStatus: z.enum(['planned', 'active', 'completed', 'archived']),
  closingCount: z.coerce
    .number({ invalid_type_error: 'Closing count must be a number' })
    .int('Closing count must be a non-negative whole number')
    .min(0, 'Closing count cannot be negative')
    .max(1_000_000)
    .nullable()
    .optional(),
  closingExceptionNote: z.string().trim().max(400).nullable().optional(),
});

export type CreateBatchInput = z.infer<typeof createBatchSchema>;
export type UpdateBatchInput = z.infer<typeof updateBatchSchema>;
export type TransitionBatchInput = z.infer<typeof transitionBatchSchema>;
