import type { DatabaseClient } from '../../database/client.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import { AuthRepository, type Queryable } from '../auth/auth.repository.js';
import type { AuthenticatedContext, RequestMetadata } from '../auth/auth.types.js';
import { BatchRepository, formatDateOnly } from '../batches/batch.repository.js';
import {
  computeBatchMetrics,
  escapeCsvCell,
  evaluateBatchAlertRules,
  isWeightOutlier,
} from './metrics.js';
import type {
  AlertStatus,
  BatchExpenseDto,
  BatchFinanceSummaryDto,
  BatchSaleDto,
  DailyLogDto,
  HealthEventDto,
  RuleAlertDto,
  VaccinationLogDto,
  WeightSampleDto,
} from './operations.types.js';

function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function isPgUnique(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

function toIso(v: Date | string): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function toIsoOrNull(v: Date | string | null | undefined): string | null {
  return v ? toIso(v) : null;
}

export class OperationsService {
  private readonly batchRepo = new BatchRepository();
  private readonly authRepo: AuthRepository;

  constructor(private readonly db: DatabaseClient) {
    this.authRepo = new AuthRepository(db);
  }

  private async fetchLogsWithCorrections(client: Queryable, tenantId: string, batchId: string): Promise<DailyLogDto[]> {
    const logsRes = await client.query<{
      id: string;
      batch_id: string;
      log_date: Date | string;
      feed_kg: string | number;
      water_liters: string | number | null;
      mortality_count: number;
      cull_count: number;
      notes: string | null;
      created_by_name: string | null;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `SELECT l.*, u.full_name AS created_by_name
       FROM daily_operational_logs l
       LEFT JOIN users u ON u.id = l.created_by
       WHERE l.tenant_id = $1 AND l.batch_id = $2
       ORDER BY l.log_date DESC, l.created_at DESC`,
      [tenantId, batchId],
    );

    if (logsRes.rows.length === 0) return [];

    const corrRes = await client.query<{
      id: string;
      daily_log_id: string;
      old_values: Record<string, unknown>;
      new_values: Record<string, unknown>;
      reason: string;
      corrected_by_name: string | null;
      created_at: Date | string;
    }>(
      `SELECT c.*, u.full_name AS corrected_by_name
       FROM operational_record_corrections c
       LEFT JOIN users u ON u.id = c.corrected_by
       WHERE c.tenant_id = $1 AND c.daily_log_id = ANY($2::uuid[])
       ORDER BY c.created_at DESC`,
      [tenantId, logsRes.rows.map((r) => r.id)],
    );

    const byLog = new Map<string, DailyLogDto['corrections']>();
    for (const c of corrRes.rows) {
      const list = byLog.get(c.daily_log_id) ?? [];
      list.push({
        id: c.id,
        oldValues: c.old_values,
        newValues: c.new_values,
        reason: c.reason,
        correctedByName: c.corrected_by_name,
        createdAt: toIso(c.created_at),
      });
      byLog.set(c.daily_log_id, list);
    }

    return logsRes.rows.map((r) => ({
      id: r.id,
      batchId: r.batch_id,
      logDate: formatDateOnly(r.log_date),
      feedKg: Number(r.feed_kg),
      waterLiters: r.water_liters !== null ? Number(r.water_liters) : null,
      mortalityCount: r.mortality_count,
      cullCount: r.cull_count,
      notes: r.notes,
      createdByName: r.created_by_name,
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
      corrections: byLog.get(r.id) ?? [],
    }));
  }

  private async fetchWeights(client: Queryable, tenantId: string, batchId: string): Promise<WeightSampleDto[]> {
    const res = await client.query<{
      id: string;
      batch_id: string;
      sample_date: Date | string;
      sample_size: number;
      avg_weight_grams: string | number;
      method: string;
      is_outlier: boolean;
      outlier_confirmed: boolean;
      notes: string | null;
      recorded_by_name: string | null;
      created_at: Date | string;
    }>(
      `SELECT w.*, u.full_name AS recorded_by_name
       FROM weight_samples w
       LEFT JOIN users u ON u.id = w.recorded_by
       WHERE w.tenant_id = $1 AND w.batch_id = $2
       ORDER BY w.sample_date DESC, w.created_at DESC`,
      [tenantId, batchId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      batchId: r.batch_id,
      sampleDate: formatDateOnly(r.sample_date),
      sampleSize: r.sample_size,
      avgWeightGrams: Number(r.avg_weight_grams),
      method: r.method,
      isOutlier: r.is_outlier,
      outlierConfirmed: r.outlier_confirmed,
      notes: r.notes,
      recordedByName: r.recorded_by_name,
      createdAt: toIso(r.created_at),
    }));
  }

  private async evaluateAndPersistAlerts(client: Queryable, tenantId: string, batchId: string): Promise<void> {
    const batch = await this.batchRepo.findById(client, tenantId, batchId);
    if (!batch || batch.status !== 'active') return;

    const logs = await this.fetchLogsWithCorrections(client, tenantId, batchId);
    const weights = await this.fetchWeights(client, tenantId, batchId);
    const metrics = computeBatchMetrics({
      openingCount: batch.opening_count,
      closingCount: batch.closing_count,
      placementDate: formatDateOnly(batch.placement_date),
      status: batch.status,
      completedAt: toIsoOrNull(batch.completed_at),
      logs,
      weights,
    });

    const evaluated = evaluateBatchAlertRules({
      batchId,
      openingCount: batch.opening_count,
      status: batch.status,
      logs,
      missingDays: metrics.completeness.missingDays,
    });

    for (const alert of evaluated) {
      await client.query(
        `INSERT INTO rule_alerts (
          tenant_id, batch_id, rule_key, rule_version, dedup_key,
          title, title_mr, severity, observed_value, threshold_rule,
          comparison_period, data_confidence, missing_data_reason,
          advisory_next_step, advisory_next_step_mr, status
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'open')
        ON CONFLICT (tenant_id, dedup_key) WHERE status IN ('open', 'acknowledged')
        DO UPDATE SET
          observed_value = EXCLUDED.observed_value,
          data_confidence = EXCLUDED.data_confidence,
          missing_data_reason = EXCLUDED.missing_data_reason,
          updated_at = NOW()`,
        [
          tenantId,
          batchId,
          alert.ruleKey,
          alert.ruleVersion,
          alert.dedupKey,
          alert.title,
          alert.titleMr,
          alert.severity,
          alert.observedValue,
          alert.thresholdRule,
          alert.comparisonPeriod,
          alert.dataConfidence,
          alert.missingDataReason,
          alert.advisoryNextStep,
          alert.advisoryNextStepMr,
        ],
      );
    }
  }

  async getBatchSummary(auth: AuthenticatedContext, batchId: string) {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');

      const [logs, weights] = await Promise.all([
        this.fetchLogsWithCorrections(client, tenantId, batchId),
        this.fetchWeights(client, tenantId, batchId),
      ]);

      const metrics = computeBatchMetrics({
        openingCount: batch.opening_count,
        closingCount: batch.closing_count,
        placementDate: formatDateOnly(batch.placement_date),
        status: batch.status,
        completedAt: toIsoOrNull(batch.completed_at),
        logs,
        weights,
      });

      const alertsRes = await client.query<Record<string, unknown>>(
        `SELECT a.*, u.full_name AS actioned_by_name
         FROM rule_alerts a
         LEFT JOIN users u ON u.id = a.actioned_by
         WHERE a.tenant_id = $1 AND a.batch_id = $2
         ORDER BY a.triggered_at DESC`,
        [tenantId, batchId],
      );

      return {
        metrics,
        recentLogs: logs.slice(0, 14),
        recentWeights: weights.slice(0, 10),
        alerts: alertsRes.rows.map(this.mapAlertRow),
      };
    });
  }

  async listDailyLogs(auth: AuthenticatedContext, batchId: string): Promise<DailyLogDto[]> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      return this.fetchLogsWithCorrections(client, tenantId, batchId);
    });
  }

  async submitDailyLog(
    auth: AuthenticatedContext,
    batchId: string,
    input: {
      logDate: string;
      feedKg: number;
      waterLiters?: number | null;
      mortalityCount: number;
      cullCount: number;
      notes?: string | null;
      idempotencyKey?: string;
    },
    headerKey: string | undefined,
    meta: RequestMetadata,
  ): Promise<{ log: DailyLogDto; idempotentReplay: boolean }> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    const idempotencyKey = headerKey?.trim() || input.idempotencyKey?.trim() || null;

    try {
      return await this.db.withTenantTransaction(tenantId, async (client) => {
        const batch = await this.batchRepo.findById(client, tenantId, batchId);
        if (!batch) throw new NotFoundError('Batch not found');
        if (batch.status === 'completed' || batch.status === 'archived') {
          throw new ConflictError('Cannot add daily logs to a completed or archived batch.', 'BATCH_READ_ONLY');
        }

        if (idempotencyKey) {
          const dup = await client.query<{ id: string }>(
            `SELECT id FROM daily_operational_logs WHERE tenant_id = $1 AND idempotency_key = $2 LIMIT 1`,
            [tenantId, idempotencyKey],
          );
          if (dup.rows[0]) {
            const all = await this.fetchLogsWithCorrections(client, tenantId, batchId);
            return { log: all.find((l) => l.id === dup.rows[0]!.id)!, idempotentReplay: true };
          }
        }

        // FR-OPS-02: Prevent daily mortality + cull exceeding current estimated live birds
        const priorLogs = await this.fetchLogsWithCorrections(client, tenantId, batchId);
        const priorLosses = priorLogs.reduce((s, l) => s + l.mortalityCount + l.cullCount, 0);
        const estimatedLive = Math.max(0, batch.opening_count - priorLosses);
        if (input.mortalityCount + input.cullCount > estimatedLive) {
          throw new BadRequestError(
            `Mortality + cull (${input.mortalityCount + input.cullCount}) exceeds estimated live birds (${estimatedLive}).`,
            { fields: { mortalityCount: 'Exceeds current estimated live bird count' } },
            'MORTALITY_EXCEEDS_LIVE_COUNT',
          );
        }

        const inserted = await client.query<{ id: string }>(
          `INSERT INTO daily_operational_logs (
            tenant_id, batch_id, log_date, feed_kg, water_liters,
            mortality_count, cull_count, notes, idempotency_key, created_by
          )
          VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10)
          RETURNING id`,
          [
            tenantId,
            batchId,
            input.logDate,
            input.feedKg,
            input.waterLiters ?? null,
            input.mortalityCount,
            input.cullCount,
            input.notes ?? null,
            idempotencyKey,
            auth.userId,
          ],
        );

        await this.authRepo.writeAuditEvent(client, {
          tenantId,
          actorUserId: auth.userId,
          action: 'daily_log.created',
          outcome: 'success',
          targetEntity: 'daily_operational_log',
          targetId: inserted.rows[0]!.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { batchId, logDate: input.logDate, feedKg: input.feedKg, mortalityCount: input.mortalityCount },
        });

        await this.evaluateAndPersistAlerts(client, tenantId, batchId);

        const logs = await this.fetchLogsWithCorrections(client, tenantId, batchId);
        return { log: logs.find((l) => l.id === inserted.rows[0]!.id)!, idempotentReplay: false };
      });
    } catch (error) {
      if (isPgUnique(error)) {
        throw new ConflictError(
          `A daily log already exists for ${input.logDate}. Use the correction workflow to amend it with a reason.`,
          'DUPLICATE_DAILY_LOG',
        );
      }
      throw error;
    }
  }

  async correctDailyLog(
    auth: AuthenticatedContext,
    batchId: string,
    logId: string,
    input: {
      feedKg: number;
      waterLiters?: number | null;
      mortalityCount: number;
      cullCount: number;
      notes?: string | null;
      reason: string;
    },
    meta: RequestMetadata,
  ): Promise<DailyLogDto> {
    if (!isUuid(batchId) || !isUuid(logId)) throw new NotFoundError('Daily log not found');
    const tenantId = auth.activeTenantId!;

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      if (batch.status === 'archived') {
        throw new ConflictError('Archived batches are strictly read-only.', 'BATCH_READ_ONLY');
      }

      const existingRes = await client.query<{
        id: string;
        feed_kg: string | number;
        water_liters: string | number | null;
        mortality_count: number;
        cull_count: number;
        notes: string | null;
      }>(
        `SELECT id, feed_kg, water_liters, mortality_count, cull_count, notes
         FROM daily_operational_logs
         WHERE tenant_id = $1 AND batch_id = $2 AND id = $3 LIMIT 1`,
        [tenantId, batchId, logId],
      );
      const existing = existingRes.rows[0];
      if (!existing) throw new NotFoundError('Daily log not found');

      // Validate total losses across batch do not exceed opening count
      const allLogs = await this.fetchLogsWithCorrections(client, tenantId, batchId);
      const otherLosses = allLogs
        .filter((l) => l.id !== logId)
        .reduce((s, l) => s + l.mortalityCount + l.cullCount, 0);
      if (otherLosses + input.mortalityCount + input.cullCount > batch.opening_count) {
        throw new BadRequestError(
          `Corrected losses would exceed opening bird count (${batch.opening_count}).`,
          undefined,
          'MORTALITY_EXCEEDS_LIVE_COUNT',
        );
      }

      const oldValues = {
        feedKg: Number(existing.feed_kg),
        waterLiters: existing.water_liters !== null ? Number(existing.water_liters) : null,
        mortalityCount: existing.mortality_count,
        cullCount: existing.cull_count,
        notes: existing.notes,
      };
      const newValues = {
        feedKg: input.feedKg,
        waterLiters: input.waterLiters ?? null,
        mortalityCount: input.mortalityCount,
        cullCount: input.cullCount,
        notes: input.notes ?? null,
      };

      await client.query(
        `UPDATE daily_operational_logs
         SET feed_kg = $4, water_liters = $5, mortality_count = $6, cull_count = $7,
             notes = $8, updated_by = $9, updated_at = NOW()
         WHERE tenant_id = $1 AND batch_id = $2 AND id = $3`,
        [tenantId, batchId, logId, newValues.feedKg, newValues.waterLiters, newValues.mortalityCount, newValues.cullCount, newValues.notes, auth.userId],
      );

      await client.query(
        `INSERT INTO operational_record_corrections (tenant_id, daily_log_id, old_values, new_values, reason, corrected_by)
         VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6)`,
        [tenantId, logId, JSON.stringify(oldValues), JSON.stringify(newValues), input.reason, auth.userId],
      );

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'daily_log.corrected',
        outcome: 'success',
        targetEntity: 'daily_operational_log',
        targetId: logId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { oldValues, newValues, reason: input.reason },
      });

      await this.evaluateAndPersistAlerts(client, tenantId, batchId);
      const updated = await this.fetchLogsWithCorrections(client, tenantId, batchId);
      return updated.find((l) => l.id === logId)!;
    });
  }

  async addWeightSample(
    auth: AuthenticatedContext,
    batchId: string,
    input: {
      sampleDate: string;
      sampleSize: number;
      avgWeightGrams: number;
      method: string;
      outlierConfirmed: boolean;
      notes?: string | null;
    },
    meta: RequestMetadata,
  ): Promise<WeightSampleDto> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      if (batch.status === 'archived') {
        throw new ConflictError('Archived batches are read-only.', 'BATCH_READ_ONLY');
      }

      const existing = await this.fetchWeights(client, tenantId, batchId);
      const outlier = isWeightOutlier(input.avgWeightGrams, existing);
      if (outlier && !input.outlierConfirmed) {
        throw new ConflictError(
          `Sample weight (${input.avgWeightGrams} g) differs sharply from previous readings. Confirm explicitly if accurate.`,
          'WEIGHT_OUTLIER_CONFIRMATION_REQUIRED',
        );
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO weight_samples (
          tenant_id, batch_id, sample_date, sample_size, avg_weight_grams,
          method, is_outlier, outlier_confirmed, notes, recorded_by
        )
        VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10)
        RETURNING id`,
        [
          tenantId,
          batchId,
          input.sampleDate,
          input.sampleSize,
          input.avgWeightGrams,
          input.method,
          outlier,
          input.outlierConfirmed,
          input.notes ?? null,
          auth.userId,
        ],
      );

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'weight_sample.created',
        outcome: 'success',
        targetEntity: 'weight_sample',
        targetId: inserted.rows[0]!.id,
        requestId: meta.requestId,
        metadata: { batchId, avgWeightGrams: input.avgWeightGrams, isOutlier: outlier },
      });

      const list = await this.fetchWeights(client, tenantId, batchId);
      return list.find((w) => w.id === inserted.rows[0]!.id)!;
    });
  }

  async listWeightSamples(auth: AuthenticatedContext, batchId: string): Promise<WeightSampleDto[]> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, (client) => this.fetchWeights(client, tenantId, batchId));
  }

  async listHealthEvents(auth: AuthenticatedContext, batchId?: string): Promise<HealthEventDto[]> {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const values: unknown[] = [tenantId];
      let filter = '';
      if (batchId && isUuid(batchId)) {
        values.push(batchId);
        filter = ` AND h.batch_id = $2`;
      }
      const res = await client.query<{
        id: string;
        batch_id: string;
        category: HealthEventDto['category'];
        severity: HealthEventDto['severity'];
        summary: string;
        details: string | null;
        occurred_at: Date | string;
        recorded_by_name: string | null;
        created_at: Date | string;
      }>(
        `SELECT h.*, u.full_name AS recorded_by_name
         FROM health_events h
         LEFT JOIN users u ON u.id = h.recorded_by
         WHERE h.tenant_id = $1${filter}
         ORDER BY h.occurred_at DESC`,
        values,
      );
      return res.rows.map((r) => ({
        id: r.id,
        batchId: r.batch_id,
        category: r.category,
        severity: r.severity,
        summary: r.summary,
        details: r.details,
        occurredAt: toIso(r.occurred_at),
        recordedByName: r.recorded_by_name,
        createdAt: toIso(r.created_at),
      }));
    });
  }

  async createHealthEvent(
    auth: AuthenticatedContext,
    batchId: string,
    input: { category: HealthEventDto['category']; severity: HealthEventDto['severity']; summary: string; details?: string | null; occurredAt?: string },
    meta: RequestMetadata,
  ): Promise<HealthEventDto> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      if (batch.status === 'archived') throw new ConflictError('Archived batches are read-only.', 'BATCH_READ_ONLY');

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO health_events (tenant_id, batch_id, category, severity, summary, details, occurred_at, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz, NOW()),$8) RETURNING id`,
        [tenantId, batchId, input.category, input.severity, input.summary, input.details ?? null, input.occurredAt ?? null, auth.userId],
      );

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'health_event.created',
        outcome: 'success',
        targetEntity: 'health_event',
        targetId: inserted.rows[0]!.id,
        requestId: meta.requestId,
        metadata: { batchId, category: input.category, severity: input.severity },
      });

      const list = await client.query<{
        id: string;
        batch_id: string;
        category: HealthEventDto['category'];
        severity: HealthEventDto['severity'];
        summary: string;
        details: string | null;
        occurred_at: Date | string;
        recorded_by_name: string | null;
        created_at: Date | string;
      }>(
        `SELECT h.*, u.full_name AS recorded_by_name FROM health_events h LEFT JOIN users u ON u.id = h.recorded_by WHERE h.id = $1`,
        [inserted.rows[0]!.id],
      );
      const r = list.rows[0]!;
      return {
        id: r.id,
        batchId: r.batch_id,
        category: r.category,
        severity: r.severity,
        summary: r.summary,
        details: r.details,
        occurredAt: toIso(r.occurred_at),
        recordedByName: r.recorded_by_name,
        createdAt: toIso(r.created_at),
      };
    });
  }

  async listVaccinations(auth: AuthenticatedContext, batchId?: string): Promise<VaccinationLogDto[]> {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const values: unknown[] = [tenantId];
      const filter = batchId && isUuid(batchId) ? ` AND v.batch_id = $2` : '';
      if (filter) values.push(batchId);
      const res = await client.query<{
        id: string;
        batch_id: string;
        product_name: string;
        scheduled_date: Date | string;
        status: VaccinationLogDto['status'];
        responsible_person: string;
        notes: string | null;
        recorded_by_name: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT v.*, u.full_name AS recorded_by_name
         FROM vaccination_logs v
         LEFT JOIN users u ON u.id = v.recorded_by
         WHERE v.tenant_id = $1${filter}
         ORDER BY v.scheduled_date DESC`,
        values,
      );
      return res.rows.map((r) => ({
        id: r.id,
        batchId: r.batch_id,
        productName: r.product_name,
        scheduledDate: formatDateOnly(r.scheduled_date),
        status: r.status,
        responsiblePerson: r.responsible_person,
        notes: r.notes,
        recordedByName: r.recorded_by_name,
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      }));
    });
  }

  async createVaccination(
    auth: AuthenticatedContext,
    batchId: string,
    input: { productName: string; scheduledDate: string; status: VaccinationLogDto['status']; responsiblePerson: string; notes?: string | null },
    meta: RequestMetadata,
  ): Promise<VaccinationLogDto> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      const res = await client.query<{
        id: string;
        batch_id: string;
        product_name: string;
        scheduled_date: Date | string;
        status: VaccinationLogDto['status'];
        responsible_person: string;
        notes: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `INSERT INTO vaccination_logs (tenant_id, batch_id, product_name, scheduled_date, status, responsible_person, notes, recorded_by)
         VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8) RETURNING *`,
        [tenantId, batchId, input.productName, input.scheduledDate, input.status, input.responsiblePerson, input.notes ?? null, auth.userId],
      );
      const r = res.rows[0]!;
      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'vaccination.created',
        outcome: 'success',
        targetEntity: 'vaccination_log',
        targetId: r.id,
        requestId: meta.requestId,
        metadata: { batchId, productName: input.productName },
      });
      return {
        id: r.id,
        batchId: r.batch_id,
        productName: r.product_name,
        scheduledDate: formatDateOnly(r.scheduled_date),
        status: r.status,
        responsiblePerson: r.responsible_person,
        notes: r.notes,
        recordedByName: null,
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      };
    });
  }

  private mapAlertRow(r: Record<string, unknown>): RuleAlertDto {
    return {
      id: String(r.id),
      batchId: String(r.batch_id),
      batchCode: typeof r.batch_code === 'string' ? r.batch_code : undefined,
      shedName: typeof r.shed_name === 'string' ? r.shed_name : undefined,
      ruleKey: String(r.rule_key),
      ruleVersion: String(r.rule_version),
      title: String(r.title),
      titleMr: String(r.title_mr),
      severity: r.severity as RuleAlertDto['severity'],
      observedValue: String(r.observed_value),
      thresholdRule: String(r.threshold_rule),
      comparisonPeriod: String(r.comparison_period),
      dataConfidence: r.data_confidence as RuleAlertDto['dataConfidence'],
      missingDataReason: r.missing_data_reason ? String(r.missing_data_reason) : null,
      advisoryNextStep: String(r.advisory_next_step),
      advisoryNextStepMr: String(r.advisory_next_step_mr),
      status: r.status as AlertStatus,
      actionedByName: r.actioned_by_name ? String(r.actioned_by_name) : null,
      actionedAt: r.actioned_at ? toIso(r.actioned_at as Date | string) : null,
      actionNote: r.action_note ? String(r.action_note) : null,
      triggeredAt: toIso(r.triggered_at as Date | string),
    };
  }

  async listAlerts(auth: AuthenticatedContext, status?: AlertStatus): Promise<RuleAlertDto[]> {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const values: unknown[] = [tenantId];
      const filter = status ? ` AND a.status = $2` : '';
      if (status) values.push(status);
      const res = await client.query<Record<string, unknown>>(
        `SELECT a.*, b.code AS batch_code, s.name AS shed_name, u.full_name AS actioned_by_name
         FROM rule_alerts a
         INNER JOIN batches b ON b.id = a.batch_id
         INNER JOIN sheds s ON s.id = b.shed_id
         LEFT JOIN users u ON u.id = a.actioned_by
         WHERE a.tenant_id = $1${filter}
         ORDER BY
           CASE a.status WHEN 'open' THEN 1 WHEN 'acknowledged' THEN 2 ELSE 3 END,
           CASE a.severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
           a.triggered_at DESC`,
        values,
      );
      return res.rows.map(this.mapAlertRow);
    });
  }

  async actionAlert(
    auth: AuthenticatedContext,
    alertId: string,
    input: { status: Exclude<AlertStatus, 'open'>; note?: string },
    meta: RequestMetadata,
  ): Promise<RuleAlertDto> {
    if (!isUuid(alertId)) throw new NotFoundError('Alert not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const updated = await client.query<Record<string, unknown>>(
        `UPDATE rule_alerts
         SET status = $3, actioned_by = $4, actioned_at = NOW(), action_note = $5, updated_at = NOW()
         WHERE tenant_id = $1 AND id = $2
         RETURNING *`,
        [tenantId, alertId, input.status, auth.userId, input.note ?? null],
      );
      if (!updated.rows[0]) throw new NotFoundError('Alert not found');

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: `alert.${input.status}`,
        outcome: 'success',
        targetEntity: 'rule_alert',
        targetId: alertId,
        requestId: meta.requestId,
        metadata: { status: input.status, note: input.note ?? null },
      });

      return this.mapAlertRow(updated.rows[0]);
    });
  }

  async getBatchFinance(auth: AuthenticatedContext, batchId: string): Promise<BatchFinanceSummaryDto> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');

      const expRes = await client.query<Record<string, unknown>>(
        `SELECT e.*, u.full_name AS created_by_name
         FROM batch_expenses e LEFT JOIN users u ON u.id = e.created_by
         WHERE e.tenant_id = $1 AND e.batch_id = $2
         ORDER BY e.expense_date DESC, e.created_at DESC`,
        [tenantId, batchId],
      );
      const salesRes = await client.query<Record<string, unknown>>(
        `SELECT s.*, u.full_name AS created_by_name
         FROM batch_sales s LEFT JOIN users u ON u.id = s.created_by
         WHERE s.tenant_id = $1 AND s.batch_id = $2
         ORDER BY s.sale_date DESC, s.created_at DESC`,
        [tenantId, batchId],
      );

      const expenses: BatchExpenseDto[] = expRes.rows.map((r) => ({
        id: String(r.id),
        batchId: String(r.batch_id),
        category: r.category as BatchExpenseDto['category'],
        description: String(r.description),
        amountInr: Number(r.amount_inr),
        currency: String(r.currency),
        expenseDate: formatDateOnly(r.expense_date as Date | string),
        allocationNote: r.allocation_note ? String(r.allocation_note) : null,
        isPostCloseAdjustment: Boolean(r.is_post_close_adjustment),
        createdByName: r.created_by_name ? String(r.created_by_name) : null,
        createdAt: toIso(r.created_at as Date | string),
      }));

      const sales: BatchSaleDto[] = salesRes.rows.map((r) => ({
        id: String(r.id),
        batchId: String(r.batch_id),
        buyerName: String(r.buyer_name),
        quantityBirds: Number(r.quantity_birds),
        totalWeightKg: Number(r.total_weight_kg),
        unitPriceInr: Number(r.unit_price_inr),
        totalAmountInr: Number(r.total_amount_inr),
        saleDate: formatDateOnly(r.sale_date as Date | string),
        isPartial: Boolean(r.is_partial),
        createdByName: r.created_by_name ? String(r.created_by_name) : null,
        createdAt: toIso(r.created_at as Date | string),
      }));

      const categoryTotals: Record<string, number> = {};
      for (const exp of expenses) {
        categoryTotals[exp.category] = Number(((categoryTotals[exp.category] ?? 0) + exp.amountInr).toFixed(2));
      }

      const totalExpensesInr = Number(expenses.reduce((s, e) => s + e.amountInr, 0).toFixed(2));
      const totalRevenueInr = Number(sales.reduce((s, x) => s + x.totalAmountInr, 0).toFixed(2));
      const includedCategories = Object.keys(categoryTotals);
      const isIncompleteCostData = !includedCategories.includes('Feed') || !includedCategories.includes('Chick Placement');

      return {
        currency: 'INR',
        totalRevenueInr,
        totalExpensesInr,
        estimatedGrossResultInr: Number((totalRevenueInr - totalExpensesInr).toFixed(2)),
        categoryTotals,
        includedCategories,
        excludedCategoriesNote: 'Land lease, depreciation, statutory taxes, and owner salary are not included.',
        isIncompleteCostData,
        hasPostCloseAdjustments: expenses.some((e) => e.isPostCloseAdjustment),
        disclaimer: 'Estimated gross result only — not an audited net profit statement.',
        expenses,
        sales,
      };
    });
  }

  async addExpense(
    auth: AuthenticatedContext,
    batchId: string,
    input: { category: BatchExpenseDto['category']; description: string; amountInr: number; expenseDate: string; allocationNote?: string | null },
    meta: RequestMetadata,
  ): Promise<BatchExpenseDto> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      if (batch.status === 'archived') throw new ConflictError('Archived batches are read-only.', 'BATCH_READ_ONLY');

      const isPostClose = batch.status === 'completed';
      if (isPostClose && auth.activeRole !== 'Owner') {
        throw new ForbiddenError('Only the farm Owner can record post-close expense adjustments.', 'FORBIDDEN');
      }

      const res = await client.query<Record<string, unknown>>(
        `INSERT INTO batch_expenses (tenant_id, batch_id, category, description, amount_inr, expense_date, allocation_note, is_post_close_adjustment, created_by)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9) RETURNING *`,
        [tenantId, batchId, input.category, input.description, input.amountInr, input.expenseDate, input.allocationNote ?? null, isPostClose, auth.userId],
      );
      const r = res.rows[0]!;
      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: isPostClose ? 'expense.post_close_adjustment' : 'expense.created',
        outcome: 'success',
        targetEntity: 'batch_expense',
        targetId: String(r.id),
        requestId: meta.requestId,
        metadata: { batchId, category: input.category, amountInr: input.amountInr },
      });

      return {
        id: String(r.id),
        batchId: String(r.batch_id),
        category: r.category as BatchExpenseDto['category'],
        description: String(r.description),
        amountInr: Number(r.amount_inr),
        currency: String(r.currency),
        expenseDate: formatDateOnly(r.expense_date as Date | string),
        allocationNote: r.allocation_note ? String(r.allocation_note) : null,
        isPostCloseAdjustment: Boolean(r.is_post_close_adjustment),
        createdByName: null,
        createdAt: toIso(r.created_at as Date | string),
      };
    });
  }

  async addSale(
    auth: AuthenticatedContext,
    batchId: string,
    input: { buyerName: string; quantityBirds: number; totalWeightKg: number; unitPriceInr: number; saleDate: string; isPartial: boolean },
    meta: RequestMetadata,
  ): Promise<BatchSaleDto> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');
      if (batch.status === 'archived') throw new ConflictError('Archived batches are read-only.', 'BATCH_READ_ONLY');

      const totalAmountInr = Number((input.totalWeightKg * input.unitPriceInr).toFixed(2));
      const res = await client.query<Record<string, unknown>>(
        `INSERT INTO batch_sales (tenant_id, batch_id, buyer_name, quantity_birds, total_weight_kg, unit_price_inr, total_amount_inr, sale_date, is_partial, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10) RETURNING *`,
        [tenantId, batchId, input.buyerName, input.quantityBirds, input.totalWeightKg, input.unitPriceInr, totalAmountInr, input.saleDate, input.isPartial, auth.userId],
      );
      const r = res.rows[0]!;
      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'sale.created',
        outcome: 'success',
        targetEntity: 'batch_sale',
        targetId: String(r.id),
        requestId: meta.requestId,
        metadata: { batchId, buyerName: input.buyerName, totalAmountInr },
      });

      return {
        id: String(r.id),
        batchId: String(r.batch_id),
        buyerName: String(r.buyer_name),
        quantityBirds: Number(r.quantity_birds),
        totalWeightKg: Number(r.total_weight_kg),
        unitPriceInr: Number(r.unit_price_inr),
        totalAmountInr: Number(r.total_amount_inr),
        saleDate: formatDateOnly(r.sale_date as Date | string),
        isPartial: Boolean(r.is_partial),
        createdByName: null,
        createdAt: toIso(r.created_at as Date | string),
      };
    });
  }

  async exportBatchCsv(auth: AuthenticatedContext, batchId: string, meta: RequestMetadata): Promise<{ filename: string; csv: string }> {
    if (!isUuid(batchId)) throw new NotFoundError('Batch not found');
    const tenantId = auth.activeTenantId!;
    const summary = await this.getBatchSummary(auth, batchId);
    const finance = await this.getBatchFinance(auth, batchId);

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const batch = await this.batchRepo.findById(client, tenantId, batchId);
      if (!batch) throw new NotFoundError('Batch not found');

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'report.batch_csv_exported',
        outcome: 'success',
        targetEntity: 'batch',
        targetId: batchId,
        requestId: meta.requestId,
      });

      const lines: string[] = [];
      const row = (cells: unknown[]) => lines.push(cells.map(escapeCsvCell).join(','));

      row(['PoultryMitra AI Batch Report', batch.code]);
      row(['Generated At', new Date().toISOString()]);
      row(['Shed', batch.shed_name, 'Bird Type', batch.bird_type, 'Status', batch.status]);
      row(['Opening Count', batch.opening_count, 'Estimated Live Count', summary.metrics.estimatedLiveCount ?? 'Insufficient Data']);
      row(['Mortality %', summary.metrics.mortalityPct ?? 'Insufficient Data', 'Formula', summary.metrics.mortalityFormula]);
      row(['FCR', summary.metrics.fcr.value ?? 'Insufficient Data', 'Note', summary.metrics.fcr.reason ?? summary.metrics.fcr.formula]);
      row(['Total Revenue (INR)', finance.totalRevenueInr, 'Total Expenses (INR)', finance.totalExpensesInr, 'Est. Gross Result (INR)', finance.estimatedGrossResultInr]);
      row(['Disclaimer', finance.disclaimer]);
      lines.push('');
      row(['DAILY LOGS']);
      row(['Date', 'Feed (kg)', 'Water (L)', 'Mortality', 'Culls', 'Notes']);
      for (const l of summary.recentLogs) {
        row([l.logDate, l.feedKg, l.waterLiters ?? '', l.mortalityCount, l.cullCount, l.notes ?? '']);
      }
      lines.push('');
      row(['EXPENSES (INR)']);
      row(['Date', 'Category', 'Description', 'Amount (INR)', 'Post-Close Adjustment']);
      for (const e of finance.expenses) {
        row([e.expenseDate, e.category, e.description, e.amountInr, e.isPostCloseAdjustment ? 'Yes' : 'No']);
      }
      lines.push('');
      row(['SALES (INR)']);
      row(['Date', 'Buyer', 'Birds', 'Weight (kg)', 'Unit Price (INR)', 'Total (INR)']);
      for (const s of finance.sales) {
        row([s.saleDate, s.buyerName, s.quantityBirds, s.totalWeightKg, s.unitPriceInr, s.totalAmountInr]);
      }

      const safeCode = batch.code.replace(/[^A-Za-z0-9_-]/g, '_');
      return { filename: `${safeCode}_report.csv`, csv: lines.join('\n') };
    });
  }

  // Bio-security sanitation & visitors
  async listBioSecurity(auth: AuthenticatedContext) {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const tasks = await client.query(`SELECT * FROM sanitation_tasks WHERE tenant_id = $1 ORDER BY created_at DESC`, [tenantId]);
      const visitors = await client.query(`SELECT * FROM visitor_logs WHERE tenant_id = $1 ORDER BY checked_in_at DESC LIMIT 50`, [tenantId]);
      return { sanitationTasks: tasks.rows, visitors: visitors.rows };
    });
  }

  async createSanitationTask(auth: AuthenticatedContext, input: { title: string; scheduleNote?: string | null }) {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO sanitation_tasks (tenant_id, title, schedule_note) VALUES ($1,$2,$3) RETURNING *`,
        [tenantId, input.title, input.scheduleNote ?? null],
      );
      return res.rows[0];
    });
  }

  async toggleSanitationTask(auth: AuthenticatedContext, taskId: string, completed: boolean) {
    if (!isUuid(taskId)) throw new NotFoundError('Task not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE sanitation_tasks
         SET completed = $3, completed_at = CASE WHEN $3 THEN NOW() ELSE NULL END, completed_by = CASE WHEN $3 THEN $4 ELSE NULL END
         WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, taskId, completed, auth.userId],
      );
      if (!res.rows[0]) throw new NotFoundError('Task not found');
      return res.rows[0];
    });
  }

  async createVisitor(auth: AuthenticatedContext, input: { name: string; roleOrCompany: string; vehicleNumber?: string | null; sanitized: boolean }) {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO visitor_logs (tenant_id, name, role_or_company, vehicle_number, sanitized, recorded_by)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [tenantId, input.name, input.roleOrCompany, input.vehicleNumber ?? null, input.sanitized, auth.userId],
      );
      return res.rows[0];
    });
  }

  async checkoutVisitor(auth: AuthenticatedContext, visitorId: string) {
    if (!isUuid(visitorId)) throw new NotFoundError('Visitor not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE visitor_logs SET status = 'Departed', checked_out_at = NOW(), sanitized = TRUE
         WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, visitorId],
      );
      if (!res.rows[0]) throw new NotFoundError('Visitor not found');
      return res.rows[0];
    });
  }

  // Inventory & purchase orders
  async listInventory(auth: AuthenticatedContext) {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const items = await client.query(`SELECT * FROM inventory_items WHERE tenant_id = $1 ORDER BY item_type, name`, [tenantId]);
      const orders = await client.query(`SELECT * FROM purchase_orders WHERE tenant_id = $1 ORDER BY ordered_at DESC LIMIT 50`, [tenantId]);
      return { items: items.rows, purchaseOrders: orders.rows };
    });
  }

  async createInventoryItem(auth: AuthenticatedContext, input: {
    itemType: string; name: string; categoryLabel: string; unit: string;
    quantity: number; maxCapacity?: number | null; reorderThreshold: number; storageNote?: string | null;
  }) {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO inventory_items (tenant_id, item_type, name, category_label, unit, quantity, max_capacity, reorder_threshold, storage_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [tenantId, input.itemType, input.name, input.categoryLabel, input.unit, input.quantity, input.maxCapacity ?? null, input.reorderThreshold, input.storageNote ?? null],
      );
      return res.rows[0];
    });
  }

  async updateInventoryQuantity(auth: AuthenticatedContext, itemId: string, quantity: number) {
    if (!isUuid(itemId)) throw new NotFoundError('Inventory item not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE inventory_items SET quantity = $3, updated_at = NOW() WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, itemId, quantity],
      );
      if (!res.rows[0]) throw new NotFoundError('Inventory item not found');
      return res.rows[0];
    });
  }

  async createPurchaseOrder(auth: AuthenticatedContext, input: {
    inventoryItemId?: string | null; supplierName: string; itemSummary: string; quantity: number; unit: string;
  }) {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO purchase_orders (tenant_id, inventory_item_id, supplier_name, item_summary, quantity, unit, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [tenantId, input.inventoryItemId ?? null, input.supplierName, input.itemSummary, input.quantity, input.unit, auth.userId],
      );
      return res.rows[0];
    });
  }

  async updatePurchaseOrderStatus(auth: AuthenticatedContext, orderId: string, status: 'Ordered' | 'In Transit' | 'Delivered') {
    if (!isUuid(orderId)) throw new NotFoundError('Purchase order not found');
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const existing = await client.query<{ inventory_item_id: string | null; quantity: string | number; status: string }>(
        `SELECT inventory_item_id, quantity, status FROM purchase_orders WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, orderId],
      );
      const row = existing.rows[0];
      if (!row) throw new NotFoundError('Purchase order not found');

      const res = await client.query(
        `UPDATE purchase_orders
         SET status = $3, delivered_at = CASE WHEN $3 = 'Delivered' THEN NOW() ELSE delivered_at END
         WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, orderId, status],
      );

      // Automatically increment linked inventory item when transitioning to Delivered
      if (status === 'Delivered' && row.status !== 'Delivered' && row.inventory_item_id) {
        await client.query(
          `UPDATE inventory_items SET quantity = quantity + $3, updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
          [tenantId, row.inventory_item_id, Number(row.quantity)],
        );
      }

      return res.rows[0];
    });
  }
}
