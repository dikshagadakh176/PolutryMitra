export type BirdType = 'Broiler' | 'Layer';
export type BatchStatus = 'planned' | 'active' | 'completed' | 'archived';

export const ALLOWED_BATCH_TRANSITIONS: Record<BatchStatus, readonly BatchStatus[]> = {
  planned: ['active', 'archived'],
  active: ['completed'],
  completed: ['archived'],
  archived: [],
};

export interface BatchRow {
  id: string;
  tenant_id: string;
  shed_id: string;
  shed_name: string;
  shed_status: 'active' | 'inactive';
  code: string;
  bird_type: BirdType;
  breed: string;
  placement_date: Date | string;
  target_harvest_day: number;
  opening_count: number;
  closing_count: number | null;
  closing_exception_note: string | null;
  status: BatchStatus;
  notes: string | null;
  idempotency_key: string | null;
  created_by: string;
  created_by_name: string | null;
  completed_at: Date | string | null;
  archived_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface BatchDailyLogStats {
  tableExists: boolean;
  logCount: number;
  totalMortality: number;
  totalCulls: number;
  lastLogDate: string | null;
}

export interface BatchDataCompletenessDto {
  hasDailyLogs: boolean;
  daysExpected: number;
  daysRecorded: number;
  missingDays: number;
  lastLogDate: string | null;
  dataStatus: 'complete' | 'partial' | 'no_data' | 'not_started';
  missingDataNote: string | null;
}

export interface BatchDto {
  id: string;
  tenantId: string;
  shedId: string;
  shedName: string;
  shedStatus: 'active' | 'inactive';
  code: string;
  birdType: BirdType;
  breed: string;
  placementDate: string;
  targetHarvestDay: number;
  openingCount: number;
  closingCount: number | null;
  closingExceptionNote: string | null;
  status: BatchStatus;
  phase: 'Starter' | 'Grower' | 'Finisher' | 'Layer Cycle' | null;
  daysOnFarm: number | null;
  recordedMortalityCount: number | null;
  recordedCullCount: number | null;
  estimatedLiveCount: number | null;
  allowedNextStatuses: BatchStatus[];
  completeness: BatchDataCompletenessDto;
  notes: string | null;
  createdByName: string | null;
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
