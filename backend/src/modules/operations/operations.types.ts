export type AlertSeverity = 'high' | 'medium' | 'low';
export type AlertStatus = 'open' | 'acknowledged' | 'actioned' | 'dismissed';
export type HealthEventCategory = 'Mortality' | 'Behavior' | 'Environment' | 'Bio-Security';
export type VaccinationStatus = 'Completed' | 'Upcoming' | 'In Progress';
export type ExpenseCategory = 'Chick Placement' | 'Feed' | 'Medicine & Vaccines' | 'Utilities' | 'Other';
export type InventoryItemType = 'feed' | 'medical' | 'disinfectant';
export type PurchaseOrderStatus = 'Ordered' | 'In Transit' | 'Delivered';

export interface DailyLogCorrectionDto {
  id: string;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  reason: string;
  correctedByName: string | null;
  createdAt: string;
}

export interface DailyLogDto {
  id: string;
  batchId: string;
  logDate: string;
  feedKg: number;
  waterLiters: number | null;
  mortalityCount: number;
  cullCount: number;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  corrections: DailyLogCorrectionDto[];
}

export interface WeightSampleDto {
  id: string;
  batchId: string;
  sampleDate: string;
  sampleSize: number;
  avgWeightGrams: number;
  method: string;
  isOutlier: boolean;
  outlierConfirmed: boolean;
  notes: string | null;
  recordedByName: string | null;
  createdAt: string;
}

export interface HealthEventDto {
  id: string;
  batchId: string;
  category: HealthEventCategory;
  severity: AlertSeverity;
  summary: string;
  details: string | null;
  occurredAt: string;
  recordedByName: string | null;
  createdAt: string;
}

export interface VaccinationLogDto {
  id: string;
  batchId: string;
  productName: string;
  scheduledDate: string;
  status: VaccinationStatus;
  responsiblePerson: string;
  notes: string | null;
  recordedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RuleAlertDto {
  id: string;
  batchId: string;
  batchCode?: string;
  shedName?: string;
  ruleKey: string;
  ruleVersion: string;
  title: string;
  titleMr: string;
  severity: AlertSeverity;
  observedValue: string;
  thresholdRule: string;
  comparisonPeriod: string;
  dataConfidence: 'verified' | 'low_confidence';
  missingDataReason: string | null;
  advisoryNextStep: string;
  advisoryNextStepMr: string;
  status: AlertStatus;
  actionedByName: string | null;
  actionedAt: string | null;
  actionNote: string | null;
  triggeredAt: string;
}

export interface BatchMetricsDto {
  openingCount: number;
  estimatedLiveCount: number | null;
  totalMortality: number | null;
  totalCulls: number | null;
  mortalityPct: number | null;
  mortalityFormula: string;
  totalFeedKg: number | null;
  avgWaterLitersPerDay: number | null;
  latestWeight: {
    avgWeightGrams: number;
    sampleSize: number;
    sampleDate: string;
    method: string;
  } | null;
  fcr: {
    value: number | null;
    status: 'calculated' | 'insufficient_data';
    formula: string;
    reason: string | null;
  };
  completeness: {
    hasDailyLogs: boolean;
    daysExpected: number;
    daysRecorded: number;
    missingDays: number;
    lastLogDate: string | null;
    dataStatus: 'complete' | 'partial' | 'no_data' | 'not_started';
  };
}

export interface BatchExpenseDto {
  id: string;
  batchId: string;
  category: ExpenseCategory;
  description: string;
  amountInr: number;
  currency: string;
  expenseDate: string;
  allocationNote: string | null;
  isPostCloseAdjustment: boolean;
  createdByName: string | null;
  createdAt: string;
}

export interface BatchSaleDto {
  id: string;
  batchId: string;
  buyerName: string;
  quantityBirds: number;
  totalWeightKg: number;
  unitPriceInr: number;
  totalAmountInr: number;
  saleDate: string;
  isPartial: boolean;
  createdByName: string | null;
  createdAt: string;
}

export interface BatchFinanceSummaryDto {
  currency: 'INR';
  totalRevenueInr: number;
  totalExpensesInr: number;
  estimatedGrossResultInr: number;
  categoryTotals: Record<string, number>;
  includedCategories: string[];
  excludedCategoriesNote: string;
  isIncompleteCostData: boolean;
  hasPostCloseAdjustments: boolean;
  disclaimer: string;
  expenses: BatchExpenseDto[];
  sales: BatchSaleDto[];
}
