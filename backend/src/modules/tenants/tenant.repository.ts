import type { Queryable } from '../auth/auth.repository.js';
import type { RoleType } from '../auth/auth.types.js';
import type {
  AuditEventQueryRow,
  FarmProfileRow,
  ShedDetailRow,
  TenantMemberRow,
} from './tenant.types.js';

export class TenantRepository {
  async getFarmProfile(db: Queryable, tenantId: string): Promise<FarmProfileRow | null> {
    const result = await db.query<FarmProfileRow>(
      `SELECT
        t.id,
        t.farm_code,
        t.name,
        t.location,
        t.timezone,
        t.total_capacity_label,
        t.market_rate_per_kg,
        t.onboarding_status,
        t.status,
        t.created_at,
        t.updated_at,
        COUNT(s.id) AS shed_count,
        COUNT(s.id) FILTER (WHERE s.status = 'active') AS active_shed_count,
        COALESCE(SUM(s.capacity) FILTER (WHERE s.status = 'active'), 0) AS total_shed_capacity
      FROM tenants t
      LEFT JOIN sheds s ON s.tenant_id = t.id
      WHERE t.id = $1
      GROUP BY t.id
      LIMIT 1`,
      [tenantId],
    );
    return result.rows[0] ?? null;
  }

  async updateFarmProfile(
    db: Queryable,
    tenantId: string,
    patch: {
      name?: string;
      location?: string;
      timezone?: string;
      totalCapacityLabel?: string | null;
      marketRatePerKg?: number | null;
    },
  ): Promise<void> {
    const sets: string[] = [];
    const values: unknown[] = [tenantId];

    if (patch.name !== undefined) {
      values.push(patch.name);
      sets.push(`name = $${values.length}`);
    }
    if (patch.location !== undefined) {
      values.push(patch.location);
      sets.push(`location = $${values.length}`);
    }
    if (patch.timezone !== undefined) {
      values.push(patch.timezone);
      sets.push(`timezone = $${values.length}`);
    }
    if (patch.totalCapacityLabel !== undefined) {
      values.push(patch.totalCapacityLabel);
      sets.push(`total_capacity_label = $${values.length}`);
    }
    if (patch.marketRatePerKg !== undefined) {
      values.push(patch.marketRatePerKg);
      sets.push(`market_rate_per_kg = $${values.length}`);
    }

    if (sets.length === 0) return;

    sets.push('updated_at = NOW()');
    await db.query(`UPDATE tenants SET ${sets.join(', ')} WHERE id = $1`, values);
  }

  async listMembers(db: Queryable, tenantId: string): Promise<TenantMemberRow[]> {
    const result = await db.query<TenantMemberRow>(
      `SELECT
        tm.id AS membership_id,
        tm.tenant_id,
        tm.user_id,
        u.full_name,
        u.email,
        u.phone,
        tm.role,
        tm.status,
        tm.assigned_scope,
        tm.advisor_expires_at,
        u.status AS user_status,
        tm.created_at,
        tm.updated_at
      FROM tenant_memberships tm
      INNER JOIN users u ON u.id = tm.user_id
      WHERE tm.tenant_id = $1
      ORDER BY
        CASE tm.role
          WHEN 'Owner' THEN 1
          WHEN 'Manager' THEN 2
          WHEN 'Worker' THEN 3
          ELSE 4
        END,
        tm.created_at ASC`,
      [tenantId],
    );
    return result.rows;
  }

  async findMemberById(db: Queryable, tenantId: string, membershipId: string): Promise<TenantMemberRow | null> {
    const result = await db.query<TenantMemberRow>(
      `SELECT
        tm.id AS membership_id,
        tm.tenant_id,
        tm.user_id,
        u.full_name,
        u.email,
        u.phone,
        tm.role,
        tm.status,
        tm.assigned_scope,
        tm.advisor_expires_at,
        u.status AS user_status,
        tm.created_at,
        tm.updated_at
      FROM tenant_memberships tm
      INNER JOIN users u ON u.id = tm.user_id
      WHERE tm.tenant_id = $1 AND tm.id = $2
      LIMIT 1`,
      [tenantId, membershipId],
    );
    return result.rows[0] ?? null;
  }

  async countActiveOwners(db: Queryable, tenantId: string): Promise<number> {
    const result = await db.query<{ count: string | number }>(
      `SELECT COUNT(*) AS count
       FROM tenant_memberships
       WHERE tenant_id = $1 AND role = 'Owner' AND status = 'active'`,
      [tenantId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async updateMember(
    db: Queryable,
    tenantId: string,
    membershipId: string,
    patch: {
      role?: RoleType;
      assignedScope?: string;
      status?: 'active' | 'revoked';
      advisorExpiresAt?: Date | null;
    },
  ): Promise<TenantMemberRow | null> {
    const sets: string[] = [];
    const values: unknown[] = [tenantId, membershipId];

    if (patch.role !== undefined) {
      values.push(patch.role);
      sets.push(`role = $${values.length}`);
    }
    if (patch.assignedScope !== undefined) {
      values.push(patch.assignedScope);
      sets.push(`assigned_scope = $${values.length}`);
    }
    if (patch.status !== undefined) {
      values.push(patch.status);
      sets.push(`status = $${values.length}`);
    }
    if (patch.advisorExpiresAt !== undefined) {
      values.push(patch.advisorExpiresAt);
      sets.push(`advisor_expires_at = $${values.length}`);
    }

    if (sets.length === 0) {
      return this.findMemberById(db, tenantId, membershipId);
    }

    sets.push('updated_at = NOW()');
    await db.query(
      `UPDATE tenant_memberships
       SET ${sets.join(', ')}
       WHERE tenant_id = $1 AND id = $2`,
      values,
    );
    return this.findMemberById(db, tenantId, membershipId);
  }

  async revokeUserSessionsForTenant(
    db: Queryable,
    userId: string,
    tenantId: string,
    reason: string,
  ): Promise<void> {
    await db.query(
      `UPDATE auth_sessions
       SET revoked_at = NOW(), revoked_reason = $3
       WHERE user_id = $1 AND active_tenant_id = $2 AND revoked_at IS NULL`,
      [userId, tenantId, reason],
    );
  }

  async listSheds(db: Queryable, tenantId: string, status?: 'active' | 'inactive'): Promise<ShedDetailRow[]> {
    const values: unknown[] = [tenantId];
    let filterSql = '';
    if (status) {
      values.push(status);
      filterSql = ` AND status = $${values.length}`;
    }
    const result = await db.query<ShedDetailRow>(
      `SELECT id, tenant_id, name, capacity, status, ventilation_mode, notes, created_at, updated_at
       FROM sheds
       WHERE tenant_id = $1${filterSql}
       ORDER BY created_at ASC`,
      values,
    );
    return result.rows;
  }

  async findShedById(db: Queryable, tenantId: string, shedId: string): Promise<ShedDetailRow | null> {
    const result = await db.query<ShedDetailRow>(
      `SELECT id, tenant_id, name, capacity, status, ventilation_mode, notes, created_at, updated_at
       FROM sheds
       WHERE tenant_id = $1 AND id = $2
       LIMIT 1`,
      [tenantId, shedId],
    );
    return result.rows[0] ?? null;
  }

  async createShed(
    db: Queryable,
    input: {
      tenantId: string;
      name: string;
      capacity: number;
      ventilationMode: string;
      notes: string | null;
    },
  ): Promise<ShedDetailRow> {
    const result = await db.query<ShedDetailRow>(
      `INSERT INTO sheds (tenant_id, name, capacity, status, ventilation_mode, notes)
       VALUES ($1, $2, $3, 'active', $4, $5)
       RETURNING id, tenant_id, name, capacity, status, ventilation_mode, notes, created_at, updated_at`,
      [input.tenantId, input.name, input.capacity, input.ventilationMode, input.notes],
    );
    return result.rows[0]!;
  }

  async updateShed(
    db: Queryable,
    tenantId: string,
    shedId: string,
    patch: {
      name?: string;
      capacity?: number;
      status?: 'active' | 'inactive';
      ventilationMode?: string;
      notes?: string | null;
    },
  ): Promise<ShedDetailRow | null> {
    const sets: string[] = [];
    const values: unknown[] = [tenantId, shedId];

    if (patch.name !== undefined) {
      values.push(patch.name);
      sets.push(`name = $${values.length}`);
    }
    if (patch.capacity !== undefined) {
      values.push(patch.capacity);
      sets.push(`capacity = $${values.length}`);
    }
    if (patch.status !== undefined) {
      values.push(patch.status);
      sets.push(`status = $${values.length}`);
    }
    if (patch.ventilationMode !== undefined) {
      values.push(patch.ventilationMode);
      sets.push(`ventilation_mode = $${values.length}`);
    }
    if (patch.notes !== undefined) {
      values.push(patch.notes);
      sets.push(`notes = $${values.length}`);
    }

    if (sets.length === 0) {
      return this.findShedById(db, tenantId, shedId);
    }

    sets.push('updated_at = NOW()');
    const result = await db.query<ShedDetailRow>(
      `UPDATE sheds
       SET ${sets.join(', ')}
       WHERE tenant_id = $1 AND id = $2
       RETURNING id, tenant_id, name, capacity, status, ventilation_mode, notes, created_at, updated_at`,
      values,
    );
    return result.rows[0] ?? null;
  }

  async hasActiveBatchesInShed(db: Queryable, tenantId: string, shedId: string): Promise<boolean> {
    // Module 3 will create the batches table; guard gracefully so FR-FARM-02 safeguard activates automatically.
    const tableCheck = await db.query<{ exists: string | null }>(
      `SELECT to_regclass('public.batches') AS exists`,
    );
    if (!tableCheck.rows[0]?.exists) {
      return false;
    }
    const batchCheck = await db.query<{ count: string | number }>(
      `SELECT COUNT(*) AS count
       FROM batches
       WHERE tenant_id = $1 AND shed_id = $2 AND status IN ('planned', 'active')`,
      [tenantId, shedId],
    );
    return Number(batchCheck.rows[0]?.count ?? 0) > 0;
  }

  async hasAnyBatchesInShed(db: Queryable, tenantId: string, shedId: string): Promise<boolean> {
    const tableCheck = await db.query<{ exists: string | null }>(
      `SELECT to_regclass('public.batches') AS exists`,
    );
    if (!tableCheck.rows[0]?.exists) {
      return false;
    }
    const batchCheck = await db.query<{ count: string | number }>(
      `SELECT COUNT(*) AS count
       FROM batches
       WHERE tenant_id = $1 AND shed_id = $2`,
      [tenantId, shedId],
    );
    return Number(batchCheck.rows[0]?.count ?? 0) > 0;
  }

  async deleteShed(db: Queryable, tenantId: string, shedId: string): Promise<boolean> {
    const result = await db.query(
      `DELETE FROM sheds WHERE tenant_id = $1 AND id = $2`,
      [tenantId, shedId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async listAuditEvents(
    db: Queryable,
    tenantId: string,
    filters: {
      search?: string;
      action?: string;
      outcome?: 'success' | 'failure' | 'denied';
      limit: number;
      offset: number;
    },
  ): Promise<{ events: AuditEventQueryRow[]; total: number }> {
    const conditions: string[] = ['ae.tenant_id = $1'];
    const values: unknown[] = [tenantId];

    if (filters.action) {
      values.push(filters.action);
      conditions.push(`ae.action = $${values.length}`);
    }
    if (filters.outcome) {
      values.push(filters.outcome);
      conditions.push(`ae.outcome = $${values.length}`);
    }
    if (filters.search && filters.search.trim().length > 0) {
      values.push(`%${filters.search.trim()}%`);
      const idx = values.length;
      conditions.push(
        `(ae.action ILIKE $${idx} OR ae.target_entity ILIKE $${idx} OR COALESCE(u.full_name, '') ILIKE $${idx} OR COALESCE(ae.metadata::text, '') ILIKE $${idx})`,
      );
    }

    const whereClause = conditions.join(' AND ');
    const countResult = await db.query<{ count: string | number }>(
      `SELECT COUNT(*) AS count
       FROM audit_events ae
       LEFT JOIN users u ON u.id = ae.actor_user_id
       WHERE ${whereClause}`,
      values,
    );

    const pagedValues = [...values, filters.limit, filters.offset];
    const rowsResult = await db.query<AuditEventQueryRow>(
      `SELECT
        ae.id,
        ae.tenant_id,
        ae.actor_user_id,
        u.full_name AS actor_name,
        u.email AS actor_email,
        ae.attempted_identifier,
        ae.action,
        ae.outcome,
        ae.target_entity,
        ae.target_id,
        ae.request_id,
        ae.metadata,
        ae.created_at
      FROM audit_events ae
      LEFT JOIN users u ON u.id = ae.actor_user_id
      WHERE ${whereClause}
      ORDER BY ae.created_at DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      pagedValues,
    );

    return {
      events: rowsResult.rows,
      total: Number(countResult.rows[0]?.count ?? 0),
    };
  }
}
