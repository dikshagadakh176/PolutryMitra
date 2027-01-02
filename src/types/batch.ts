export type BirdType = 'Broiler' | 'Layer';
export type BatchStatus = 'planned' | 'active' | 'completed' | 'archived';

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

export interface BatchCountsDto {
  total: number;
  planned: number;
  active: number;
  completed: number;
  archived: number;
}
