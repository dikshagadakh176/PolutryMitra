import type { Queryable } from '../auth/auth.repository.js';
import type { BatchDailyLogStats, BatchRow, BatchStatus, BirdType } from './batch.types.js';

const BATCH_SELECT = `
  SELECT
    b.id,
    b.tenant_id,
    b.shed_id,
    s.name AS shed_name,
    s.status AS shed_status,
    b.code,
    b.bird_type,
    b.breed,
    b.placement_date,
    b.target_harvest_day,
    b.opening_count,
    b.closing_count,
    b.closing_exception_note,
    b.status,
    b.notes,
    b.idempotency_key,
    b.created_by,
    u.full_name AS created_by_name,
    b.completed_at,
    b.archived_at,
    b.created_at,
    b.updated_at
  FROM batches b
  INNER JOIN sheds s ON s.id = b.shed_id
  LEFT JOIN users u ON u.id = b.created_by
`;

export class BatchRepository {
  async listBatches(
    db: Queryable,
    tenantId: string,
    filters: {
      status?: BatchStatus;
      shedId?: string;
      birdType?: BirdType;
      search?: string;
    },
  ): Promise<BatchRow[]> {
    const conditions: string[] = ['b.tenant_id = $1'];
    const values: unknown[] = [tenantId];

    if (filters.status) {
      values.push(filters.status);
      conditions.push(`b.status = $${values.length}`);
    }
    if (filters.shedId) {
      values.push(filters.shedId);
      conditions.push(`b.shed_id = $${values.length}`);
    }
    if (filters.birdType) {
      values.push(filters.birdType);
      conditions.push(`b.bird_type = $${values.length}`);
    }
    if (filters.search && filters.search.trim().length > 0) {
      values.push(`%${filters.search.trim()}%`);
      const idx = values.length;
      conditions.push(`(b.code ILIKE $${idx} OR b.breed ILIKE $${idx} OR s.name ILIKE $${idx})`);
    }

    const result = await db.query<BatchRow>(
      `${BATCH_SELECT}
       WHERE ${conditions.join(' AND ')}
       ORDER BY b.placement_date DESC, b.created_at DESC`,
      values,
    );
    return result.rows;
  }

  async findById(db: Queryable, tenantId: string, batchId: string): Promise<BatchRow | null> {
    const result = await db.query<BatchRow>(
      `${BATCH_SELECT}
       WHERE b.tenant_id = $1 AND b.id = $2
       LIMIT 1`,
      [tenantId, batchId],
    );
    return result.rows[0] ?? null;
  }

  async findByIdempotencyKey(
    db: Queryable,
    tenantId: string,
    idempotencyKey: string,
  ): Promise<BatchRow | null> {
    const result = await db.query<BatchRow>(
      `${BATCH_SELECT}
       WHERE b.tenant_id = $1 AND b.idempotency_key = $2
       LIMIT 1`,
      [tenantId, idempotencyKey],
    );
    return result.rows[0] ?? null;
  }

  async create(
    db: Queryable,
    input: {
      tenantId: string;
      shedId: string;
      code: string;
      birdType: BirdType;
      breed: string;
      placementDate: string;
      targetHarvestDay: number;
      openingCount: number;
      status: 'planned' | 'active';
      notes: string | null;
      idempotencyKey: string | null;
      createdBy: string;
    },
  ): Promise<BatchRow> {
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO batches (
        tenant_id, shed_id, code, bird_type, breed, placement_date,
        target_harvest_day, opening_count, status, notes, idempotency_key, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12)
      RETURNING id`,
      [
        input.tenantId,
        input.shedId,
        input.code,
        input.birdType,
        input.breed,
        input.placementDate,
        input.targetHarvestDay,
        input.openingCount,
        input.status,
        input.notes,
        input.idempotencyKey,
        input.createdBy,
      ],
    );
    return (await this.findById(db, input.tenantId, inserted.rows[0]!.id))!;
  }

  async update(
    db: Queryable,
    tenantId: string,
    batchId: string,
    patch: {
      code?: string;
      shedId?: string;
      birdType?: BirdType;
      breed?: string;
      placementDate?: string;
      targetHarvestDay?: number;
      openingCount?: number;
      notes?: string | null;
    },
  ): Promise<BatchRow | null> {
    const sets: string[] = [];
    const values: unknown[] = [tenantId, batchId];

    if (patch.code !== undefined) {
      values.push(patch.code);
      sets.push(`code = $${values.length}`);
    }
    if (patch.shedId !== undefined) {
      values.push(patch.shedId);
      sets.push(`shed_id = $${values.length}`);
    }
    if (patch.birdType !== undefined) {
      values.push(patch.birdType);
      sets.push(`bird_type = $${values.length}`);
    }
    if (patch.breed !== undefined) {
      values.push(patch.breed);
      sets.push(`breed = $${values.length}`);
    }
    if (patch.placementDate !== undefined) {
      values.push(patch.placementDate);
      sets.push(`placement_date = $${values.length}::date`);
    }
    if (patch.targetHarvestDay !== undefined) {
      values.push(patch.targetHarvestDay);
      sets.push(`target_harvest_day = $${values.length}`);
    }
    if (patch.openingCount !== undefined) {
      values.push(patch.openingCount);
      sets.push(`opening_count = $${values.length}`);
    }
    if (patch.notes !== undefined) {
      values.push(patch.notes);
      sets.push(`notes = $${values.length}`);
    }

    if (sets.length === 0) {
      return this.findById(db, tenantId, batchId);
    }

    sets.push('updated_at = NOW()');
    await db.query(
      `UPDATE batches
       SET ${sets.join(', ')}
       WHERE tenant_id = $1 AND id = $2`,
      values,
    );
    return this.findById(db, tenantId, batchId);
  }

  async transitionStatus(
    db: Queryable,
    tenantId: string,
    batchId: string,
    input: {
      nextStatus: BatchStatus;
      closingCount?: number | null;
      closingExceptionNote?: string | null;
    },
  ): Promise<BatchRow | null> {
    const sets = ['status = $3', 'updated_at = NOW()'];
    const values: unknown[] = [tenantId, batchId, input.nextStatus];

    if (input.nextStatus === 'completed') {
      sets.push('completed_at = NOW()');
      if (input.closingCount !== undefined) {
        values.push(input.closingCount);
        sets.push(`closing_count = $${values.length}`);
      }
      if (input.closingExceptionNote !== undefined) {
        values.push(input.closingExceptionNote);
        sets.push(`closing_exception_note = $${values.length}`);
      }
    } else if (input.nextStatus === 'archived') {
      sets.push('archived_at = NOW()');
    }

    await db.query(
      `UPDATE batches
       SET ${sets.join(', ')}
       WHERE tenant_id = $1 AND id = $2`,
      values,
    );
    return this.findById(db, tenantId, batchId);
  }

  async getDailyLogStats(
    db: Queryable,
    tenantId: string,
    batchId: string,
  ): Promise<BatchDailyLogStats> {
    // Module 4 creates daily_operational_logs; gracefully report missing data rather than zeroing it.
    const tableCheck = await db.query<{ exists: string | null }>(
      `SELECT to_regclass('public.daily_operational_logs') AS exists`,
    );
    if (!tableCheck.rows[0]?.exists) {
      return {
        tableExists: false,
        logCount: 0,
        totalMortality: 0,
        totalCulls: 0,
        lastLogDate: null,
      };
    }

    const res = await db.query<{
      log_count: string | number;
      total_mortality: string | number | null;
      total_culls: string | number | null;
      last_log_date: Date | string | null;
    }>(
      `SELECT
        COUNT(DISTINCT log_date) AS log_count,
        COALESCE(SUM(mortality_count), 0) AS total_mortality,
        COALESCE(SUM(cull_count), 0) AS total_culls,
        MAX(log_date) AS last_log_date
       FROM daily_operational_logs
       WHERE tenant_id = $1 AND batch_id = $2`,
      [tenantId, batchId],
    );
    const row = res.rows[0];
    const rawDate = row?.last_log_date;
    return {
      tableExists: true,
      logCount: Number(row?.log_count ?? 0),
      totalMortality: Number(row?.total_mortality ?? 0),
      totalCulls: Number(row?.total_culls ?? 0),
      lastLogDate: rawDate ? formatDateOnly(rawDate) : null,
    };
  }
}

export function formatDateOnly(value: Date | string): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}
