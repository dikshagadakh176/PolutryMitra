import { z } from 'zod';

const isoDateSchema = z
  .string({ required_error: 'Date is required' })
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const createDailyLogSchema = z.object({
  logDate: isoDateSchema,
  feedKg: z.coerce
    .number({ invalid_type_error: 'Feed quantity must be a number' })
    .min(0, 'Feed quantity cannot be negative')
    .max(500_000),
  waterLiters: z.coerce
    .number({ invalid_type_error: 'Water quantity must be a number' })
    .min(0, 'Water quantity cannot be negative')
    .max(5_000_000)
    .nullable()
    .optional(),
  mortalityCount: z.coerce.number().int('Must be a whole number').min(0, 'Cannot be negative').default(0),
  cullCount: z.coerce.number().int('Must be a whole number').min(0, 'Cannot be negative').default(0),
  notes: z.string().trim().max(500).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const correctDailyLogSchema = z.object({
  feedKg: z.coerce.number().min(0).max(500_000),
  waterLiters: z.coerce.number().min(0).max(5_000_000).nullable().optional(),
  mortalityCount: z.coerce.number().int().min(0),
  cullCount: z.coerce.number().int().min(0),
  notes: z.string().trim().max(500).nullable().optional(),
  reason: z
    .string({ required_error: 'A written correction reason is required' })
    .trim()
    .min(3, 'Provide a clear reason for the audit trail (at least 3 characters)')
    .max(300),
});

export const createWeightSampleSchema = z.object({
  sampleDate: isoDateSchema,
  sampleSize: z.coerce.number().int('Sample size must be a whole number').positive('Sample size must be positive').max(10_000),
  avgWeightGrams: z.coerce
    .number({ invalid_type_error: 'Weight must be a number' })
    .positive('Average weight must be greater than zero')
    .max(15_000, 'Average weight exceeds biological range'),
  method: z.string().trim().min(2).max(80).default('Manual Sample Scale'),
  outlierConfirmed: z.boolean().default(false),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const createHealthEventSchema = z.object({
  category: z.enum(['Mortality', 'Behavior', 'Environment', 'Bio-Security']),
  severity: z.enum(['high', 'medium', 'low']),
  summary: z.string().trim().min(3, 'Summary is required').max(180),
  details: z.string().trim().max(800).nullable().optional(),
  occurredAt: z.string().datetime().optional(),
});

export const createVaccinationSchema = z.object({
  productName: z.string().trim().min(2, 'Product/vaccine name is required').max(120),
  scheduledDate: isoDateSchema,
  status: z.enum(['Completed', 'Upcoming', 'In Progress']).default('Upcoming'),
  responsiblePerson: z.string().trim().min(2, 'Responsible person is required').max(120),
  notes: z.string().trim().max(400).nullable().optional(),
});

export const updateVaccinationStatusSchema = z.object({
  status: z.enum(['Completed', 'Upcoming', 'In Progress']),
  notes: z.string().trim().max(400).nullable().optional(),
});

export const actionAlertSchema = z.object({
  status: z.enum(['acknowledged', 'actioned', 'dismissed']),
  note: z.string().trim().max(300).optional(),
});

export const createExpenseSchema = z.object({
  category: z.enum(['Chick Placement', 'Feed', 'Medicine & Vaccines', 'Utilities', 'Other']),
  description: z.string().trim().min(2, 'Description is required').max(200),
  amountInr: z.coerce.number().positive('Amount must be greater than zero').max(100_000_000),
  expenseDate: isoDateSchema,
  allocationNote: z.string().trim().max(240).nullable().optional(),
});

export const createSaleSchema = z.object({
  buyerName: z.string().trim().min(2, 'Buyer name is required').max(160),
  quantityBirds: z.coerce.number().int().positive('Quantity must be positive').max(1_000_000),
  totalWeightKg: z.coerce.number().positive('Total weight must be positive').max(10_000_000),
  unitPriceInr: z.coerce.number().positive('Unit price must be positive').max(100_000),
  saleDate: isoDateSchema,
  isPartial: z.boolean().default(true),
});

export const createSanitationTaskSchema = z.object({
  title: z.string().trim().min(2, 'Task title is required').max(160),
  scheduleNote: z.string().trim().max(160).nullable().optional(),
});

export const toggleSanitationTaskSchema = z.object({
  completed: z.boolean(),
});

export const createVisitorSchema = z.object({
  name: z.string().trim().min(2, 'Visitor name is required').max(120),
  roleOrCompany: z.string().trim().min(2).max(120),
  vehicleNumber: z.string().trim().max(40).nullable().optional(),
  sanitized: z.boolean().default(false),
});

export const createInventoryItemSchema = z.object({
  itemType: z.enum(['feed', 'medical', 'disinfectant']),
  name: z.string().trim().min(2, 'Item name is required').max(120),
  categoryLabel: z.string().trim().min(2).max(80),
  unit: z.string().trim().min(1).max(30),
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative').max(10_000_000),
  maxCapacity: z.coerce.number().positive().max(10_000_000).nullable().optional(),
  reorderThreshold: z.coerce.number().min(0).max(10_000_000).default(0),
  storageNote: z.string().trim().max(120).nullable().optional(),
});

export const updateInventoryQuantitySchema = z.object({
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative').max(10_000_000),
});

export const createPurchaseOrderSchema = z.object({
  inventoryItemId: z.string().uuid().nullable().optional(),
  supplierName: z.string().trim().min(2, 'Supplier name is required').max(120),
  itemSummary: z.string().trim().min(2, 'Item summary is required').max(180),
  quantity: z.coerce.number().positive('Quantity must be greater than zero').max(10_000_000),
  unit: z.string().trim().min(1).max(30),
});

export const updatePurchaseOrderStatusSchema = z.object({
  status: z.enum(['Ordered', 'In Transit', 'Delivered']),
});
