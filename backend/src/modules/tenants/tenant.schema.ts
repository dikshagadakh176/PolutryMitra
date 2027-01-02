import { z } from 'zod';

const uuidSchema = z.string().uuid('Must be a valid UUID');

export const switchTenantSchema = z.object({
  tenantId: uuidSchema,
});

export const updateFarmProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Farm name must be at least 2 characters').max(120).optional(),
    location: z.string().trim().min(2, 'Location must be at least 2 characters').max(200).optional(),
    timezone: z.string().trim().min(2).max(64).optional(),
    totalCapacityLabel: z.string().trim().max(80).nullable().optional(),
    marketRatePerKg: z.coerce
      .number({ invalid_type_error: 'Market rate must be a number' })
      .positive('Market rate must be greater than zero')
      .max(100000)
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one farm profile field to update',
  });

export const updateMemberSchema = z
  .object({
    role: z.enum(['Owner', 'Manager', 'Worker', 'Advisor']).optional(),
    assignedScope: z.string().trim().min(2, 'Scope must be at least 2 characters').max(160).optional(),
    status: z.enum(['active', 'revoked']).optional(),
    advisorExpiresAt: z
      .string()
      .datetime({ message: 'Advisor expiry must be a valid ISO date-time string' })
      .nullable()
      .optional(),
    reason: z.string().trim().max(240).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one membership field to update',
  });

export const revokeAdvisorSchema = z
  .object({
    reason: z.string().trim().max(240).optional(),
  })
  .optional()
  .default({});

export const createShedSchema = z.object({
  name: z.string({ required_error: 'Shed name is required' }).trim().min(1, 'Shed name is required').max(80),
  capacity: z.coerce
    .number({ invalid_type_error: 'Capacity must be a number' })
    .int('Capacity must be a whole number')
    .positive('Capacity must be greater than zero')
    .max(1_000_000),
  ventilationMode: z.string().trim().min(1).max(80).default('Manual Baseline'),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const updateShedSchema = z
  .object({
    name: z.string().trim().min(1, 'Shed name cannot be empty').max(80).optional(),
    capacity: z.coerce
      .number({ invalid_type_error: 'Capacity must be a number' })
      .int('Capacity must be a whole number')
      .positive('Capacity must be greater than zero')
      .max(1_000_000)
      .optional(),
    status: z.enum(['active', 'inactive']).optional(),
    ventilationMode: z.string().trim().min(1).max(80).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one shed field to update',
  });

export type SwitchTenantInput = z.infer<typeof switchTenantSchema>;
export type UpdateFarmProfileInput = z.infer<typeof updateFarmProfileSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type CreateShedInput = z.infer<typeof createShedSchema>;
export type UpdateShedInput = z.infer<typeof updateShedSchema>;
