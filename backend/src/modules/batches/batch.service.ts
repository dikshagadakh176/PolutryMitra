import type { DatabaseClient } from '../../database/client.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import { AuthRepository } from '../auth/auth.repository.js';
import type { AuthenticatedContext, RequestMetadata } from '../auth/auth.types.js';
import { roleHasPermission } from '../tenants/rbac.js';
import { TenantRepository } from '../tenants/tenant.repository.js';
import { BatchRepository, formatDateOnly } from './batch.repository.js';
import type { CreateBatchInput, TransitionBatchInput, UpdateBatchInput } from './batch.schema.js';
import {
  ALLOWED_BATCH_TRANSITIONS,
  type BatchDailyLogStats,
  type BatchDataCompletenessDto,
  type BatchDto,
  type BatchRow,
  type BatchStatus,
  type BirdType,
} from './batch.types.js';

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function computeDaysOnFarm(placementDate: string, status: BatchStatus, completedAt: Date | string | null): number | null {
  if (status === 'planned') return null;
  const startMs = Date.parse(`${placementDate}T00:00:00Z`);
  if (Number.isNaN(startMs)) return null;

  const endRef = status === 'completed' || status === 'archived'
    ? (completedAt ? new Date(completedAt) : new Date())
    : new Date();
  const endDayMs = Date.UTC(endRef.getUTCFullYear(), endRef.getUTCMonth(), endRef.getUTCDate());
  if (endDayMs < startMs) return null;

  return Math.floor((endDayMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

function computePhase(birdType: BirdType, daysOnFarm: number | null): BatchDto['phase'] {
  if (daysOnFarm === null) return null;
  if (birdType === 'Layer') return 'Layer Cycle';
  if (daysOnFarm <= 14) return 'Starter';
  if (daysOnFarm <= 28) return 'Grower';
  return 'Finisher';
}

function buildCompleteness(
  row: BatchRow,
  daysOnFarm: number | null,
  stats: BatchDailyLogStats,
): BatchDataCompletenessDto {
  if (row.status === 'planned' || daysOnFarm === null) {
    return {
      hasDailyLogs: false,
      daysExpected: 0,
      daysRecorded: 0,
      missingDays: 0,
      lastLogDate: null,
      dataStatus: 'not_started',
      missingDataNote: 'Batch has not started yet.',
    };
  }

  if (!stats.tableExists || stats.logCount === 0) {
    return {
      hasDailyLogs: false,
      daysExpected: daysOnFarm,
      daysRecorded: 0,
      missingDays: daysOnFarm,
      lastLogDate: null,
      dataStatus: 'no_data',
      missingDataNote: 'No daily operational logs recorded yet. Missing entries are not treated as zero.',
    };
  }

  const missingDays = Math.max(0, daysOnFarm - stats.logCount);
  return {
    hasDailyLogs: true,
    daysExpected: daysOnFarm,
    daysRecorded: stats.logCount,
    missingDays,
    lastLogDate: stats.lastLogDate,
    dataStatus: missingDays === 0 ? 'complete' : 'partial',
    missingDataNote:
      missingDays > 0
        ? `${missingDays} day(s) missing daily operational records.`
        : null,
  };
}

function toBatchDto(row: BatchRow, stats: BatchDailyLogStats): BatchDto {
  const placementDate = formatDateOnly(row.placement_date);
  const daysOnFarm = computeDaysOnFarm(placementDate, row.status, row.completed_at);
  const completeness = buildCompleteness(row, daysOnFarm, stats);

  // PRD FR-BATCH-03: Never silently treat missing mortality/cull data as zero.
  const hasRecordedLosses = stats.tableExists && stats.logCount > 0;
  const recordedMortalityCount = hasRecordedLosses ? stats.totalMortality : null;
  const recordedCullCount = hasRecordedLosses ? stats.totalCulls : null;
  const estimatedLiveCount =
    row.status === 'completed' || row.status === 'archived'
      ? row.closing_count
      : hasRecordedLosses
      ? Math.max(0, row.opening_count - stats.totalMortality - stats.totalCulls)
      : row.opening_count;

  return {
    id: row.id,
    tenantId: row.tenant_id,
    shedId: row.shed_id,
    shedName: row.shed_name,
    shedStatus: row.shed_status,
    code: row.code,
    birdType: row.bird_type,
    breed: row.breed,
    placementDate,
    targetHarvestDay: row.target_harvest_day,
    openingCount: row.opening_count,
    closingCount: row.closing_count,
    closingExceptionNote: row.closing_exception_note,
    status: row.status,
    phase: computePhase(row.bird_type, daysOnFarm),
    daysOnFarm,
    recordedMortalityCount,
    recordedCullCount,
    estimatedLiveCount,
    allowedNextStatuses: [...ALLOWED_BATCH_TRANSITIONS[row.status]],
    completeness,
    notes: row.notes,
    createdByName: row.created_by_name,
    completedAt: toIsoOrNull(row.completed_at),
    archivedAt: toIsoOrNull(row.archived_at),
    createdAt: toIsoOrNull(row.created_at)!,
    updatedAt: toIsoOrNull(row.updated_at)!,
  };
}

export class BatchService {
  private readonly batchRepo = new BatchRepository();
  private readonly tenantRepo = new TenantRepository();
  private readonly authRepo: AuthRepository;

  constructor(private readonly db: DatabaseClient) {
    this.authRepo = new AuthRepository(db);
  }

  async listBatches(
    auth: AuthenticatedContext,
    filters: { status?: BatchStatus; shedId?: string; birdType?: BirdType; search?: string },
  ): Promise<{ batches: BatchDto[]; counts: Record<BatchStatus | 'total', number> }> {
    const tenantId = auth.activeTenantId!;
    if (filters.shedId && !isUuid(filters.shedId)) {
      throw new BadRequestError('Invalid shedId filter');
    }

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const rows = await this.batchRepo.listBatches(client, tenantId, filters);
      const batches: BatchDto[] = [];
      for (const row of rows) {
        const stats = await this.batchRepo.getDailyLogStats(client, tenantId, row.id);
        batches.push(toBatchDto(row, stats));
      }

      const allRows = await this.batchRepo.listBatches(client, tenantId, {});
      const counts = {
        total: allRows.length,
        planned: allRows.filter((b) => b.status === 'planned').length,
        active: allRows.filter((b) => b.status === 'active').length,
        completed: allRows.filter((b) => b.status === 'completed').length,
        archived: allRows.filter((b) => b.status === 'archived').length,
      };

      return { batches, counts };
    });
  }

  async getBatch(auth: AuthenticatedContext, batchId: string): Promise<BatchDto> {
    if (!isUuid(batchId)) {
      throw new NotFoundError('Batch not found');
    }
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const row = await this.batchRepo.findById(client, tenantId, batchId);
      if (!row) {
        throw new NotFoundError('Batch not found');
      }
      const stats = await this.batchRepo.getDailyLogStats(client, tenantId, row.id);
      return toBatchDto(row, stats);
    });
  }

  async createBatch(
    auth: AuthenticatedContext,
    input: CreateBatchInput,
    headerIdempotencyKey: string | undefined,
    meta: RequestMetadata,
  ): Promise<{ batch: BatchDto; idempotentReplay: boolean }> {
    const tenantId = auth.activeTenantId!;
    const idempotencyKey = headerIdempotencyKey?.trim() || input.idempotencyKey?.trim() || null;

    try {
      return await this.db.withTenantTransaction(tenantId, async (client) => {
        // FR-BATCH-04: Return existing batch safely on retry with matching idempotency key
        if (idempotencyKey) {
          const existing = await this.batchRepo.findByIdempotencyKey(client, tenantId, idempotencyKey);
          if (existing) {
            const stats = await this.batchRepo.getDailyLogStats(client, tenantId, existing.id);
            return { batch: toBatchDto(existing, stats), idempotentReplay: true };
          }
        }

        // FR-BATCH-01: Shed must belong to the same farm tenant and be active
        const shed = await this.tenantRepo.findShedById(client, tenantId, input.shedId);
        if (!shed) {
          throw new BadRequestError('Selected shed does not belong to this farm.', {
            fields: { shedId: 'Select a valid shed belonging to your farm' },
          });
        }
        if (shed.status !== 'active') {
          throw new ConflictError('Cannot place a new batch in an inactive shed.', 'SHED_INACTIVE');
        }

        const created = await this.batchRepo.create(client, {
          tenantId,
          shedId: shed.id,
          code: input.code,
          birdType: input.birdType,
          breed: input.breed,
          placementDate: input.placementDate,
          targetHarvestDay: input.targetHarvestDay,
          openingCount: input.openingCount,
          status: input.status,
          notes: input.notes ?? null,
          idempotencyKey,
          createdBy: auth.userId,
        });

        await this.authRepo.writeAuditEvent(client, {
          tenantId,
          actorUserId: auth.userId,
          action: 'batch.created',
          outcome: 'success',
          targetEntity: 'batch',
          targetId: created.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: {
            code: created.code,
            shedId: created.shed_id,
            birdType: created.bird_type,
            openingCount: created.opening_count,
            status: created.status,
          },
        });

        const stats = await this.batchRepo.getDailyLogStats(client, tenantId, created.id);
        return { batch: toBatchDto(created, stats), idempotentReplay: false };
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        // Race-safe idempotency check
        if (idempotencyKey) {
          const replay = await this.db.withTenantTransaction(tenantId, async (client) => {
            const existing = await this.batchRepo.findByIdempotencyKey(client, tenantId, idempotencyKey);
            if (!existing) return null;
            const stats = await this.batchRepo.getDailyLogStats(client, tenantId, existing.id);
            return toBatchDto(existing, stats);
          });
          if (replay) {
            return { batch: replay, idempotentReplay: true };
          }
        }
        throw new ConflictError('A batch with that code already exists on this farm.', 'BATCH_CODE_EXISTS', {
          fields: { code: 'Batch code must be unique within the farm' },
        });
      }
      throw error;
    }
  }

  async updateBatch(
    auth: AuthenticatedContext,
    batchId: string,
    input: UpdateBatchInput,
    meta: RequestMetadata,
  ): Promise<BatchDto> {
    if (!isUuid(batchId)) {
      throw new NotFoundError('Batch not found');
    }
    const tenantId = auth.activeTenantId!;

    try {
      return await this.db.withTenantTransaction(tenantId, async (client) => {
        const before = await this.batchRepo.findById(client, tenantId, batchId);
        if (!before) {
          throw new NotFoundError('Batch not found');
        }
        if (before.status === 'completed' || before.status === 'archived') {
          throw new ConflictError(
            `Batch in "${before.status}" status is read-only and cannot be modified.`,
            'BATCH_READ_ONLY',
          );
        }

        if (input.shedId && input.shedId !== before.shed_id) {
          const targetShed = await this.tenantRepo.findShedById(client, tenantId, input.shedId);
          if (!targetShed) {
            throw new BadRequestError('Selected shed does not belong to this farm.', {
              fields: { shedId: 'Select a valid shed belonging to your farm' },
            });
          }
          if (targetShed.status !== 'active') {
            throw new ConflictError('Cannot move batch to an inactive shed.', 'SHED_INACTIVE');
          }
        }

        const updated = await this.batchRepo.update(client, tenantId, batchId, input);
        if (!updated) {
          throw new NotFoundError('Batch not found');
        }

        await this.authRepo.writeAuditEvent(client, {
          tenantId,
          actorUserId: auth.userId,
          action: 'batch.updated',
          outcome: 'success',
          targetEntity: 'batch',
          targetId: batchId,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: {
            oldValues: {
              code: before.code,
              shedId: before.shed_id,
              openingCount: before.opening_count,
            },
            newValues: {
              code: updated.code,
              shedId: updated.shed_id,
              openingCount: updated.opening_count,
            },
          },
        });

        const stats = await this.batchRepo.getDailyLogStats(client, tenantId, updated.id);
        return toBatchDto(updated, stats);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError('A batch with that code already exists on this farm.', 'BATCH_CODE_EXISTS', {
          fields: { code: 'Batch code must be unique within the farm' },
        });
      }
      throw error;
    }
  }

  async transitionBatchStatus(
    auth: AuthenticatedContext,
    batchId: string,
    input: TransitionBatchInput,
    meta: RequestMetadata,
  ): Promise<BatchDto> {
    if (!isUuid(batchId)) {
      throw new NotFoundError('Batch not found');
    }
    const tenantId = auth.activeTenantId!;

    // FR-BATCH-05: Archiving requires Owner-level batch:archive permission
    if (input.nextStatus === 'archived' && !roleHasPermission(auth.activeRole, 'batch:archive')) {
      throw new ForbiddenError('Only the farm Owner can archive a batch.', 'FORBIDDEN');
    }

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const existing = await this.batchRepo.findById(client, tenantId, batchId);
      if (!existing) {
        throw new NotFoundError('Batch not found');
      }

      const allowed = ALLOWED_BATCH_TRANSITIONS[existing.status];
      if (!allowed.includes(input.nextStatus)) {
        throw new ConflictError(
          `Cannot transition batch from "${existing.status}" to "${input.nextStatus}".`,
          'INVALID_STATUS_TRANSITION',
          { allowedNextStatuses: allowed },
        );
      }

      // FR-BATCH-02: Completion requires closing count or explicit documented exception
      const hasClosingCount = input.closingCount !== undefined && input.closingCount !== null;
      const hasExceptionNote = Boolean(input.closingExceptionNote && input.closingExceptionNote.trim().length > 0);
      if (input.nextStatus === 'completed' && !hasClosingCount && !hasExceptionNote) {
        throw new BadRequestError(
          'Completing a batch requires a closing bird count or a documented exception reason.',
          {
            fields: {
              closingCount: 'Enter closing bird count or provide an exception reason',
            },
          },
          'CLOSING_DATA_REQUIRED',
        );
      }

      const updated = await this.batchRepo.transitionStatus(client, tenantId, batchId, {
        nextStatus: input.nextStatus,
        closingCount: input.closingCount ?? null,
        closingExceptionNote: input.closingExceptionNote?.trim() || null,
      });

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: input.nextStatus === 'archived' ? 'batch.archived' : 'batch.status_changed',
        outcome: 'success',
        targetEntity: 'batch',
        targetId: batchId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: {
          code: existing.code,
          oldStatus: existing.status,
          newStatus: input.nextStatus,
          closingCount: input.closingCount ?? null,
          closingExceptionNote: input.closingExceptionNote?.trim() || null,
        },
      });

      const stats = await this.batchRepo.getDailyLogStats(client, tenantId, updated!.id);
      return toBatchDto(updated!, stats);
    });
  }
}
