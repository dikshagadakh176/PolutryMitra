import type { AppConfig } from '../../config/env.js';
import type { DatabaseClient } from '../../database/client.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import { signAccessToken } from '../auth/auth.crypto.js';
import { AuthRepository } from '../auth/auth.repository.js';
import type { AuthenticatedContext, MembershipDto, RequestMetadata } from '../auth/auth.types.js';
import { getPermissionsForRole } from './rbac.js';
import { TenantRepository } from './tenant.repository.js';
import type {
  CreateShedInput,
  UpdateFarmProfileInput,
  UpdateMemberInput,
  UpdateShedInput,
} from './tenant.schema.js';
import type {
  AuditEventDto,
  AuditEventQueryRow,
  FarmProfileDto,
  FarmProfileRow,
  ShedDetailRow,
  ShedDto,
  TenantMemberDto,
  TenantMemberRow,
} from './tenant.types.js';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return toIso(value);
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}

function isPgForeignKeyViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = (error as { code?: string }).code;
  if (code === '23503' || code === '23001') {
    return true;
  }
  const cause = (error as { cause?: unknown }).cause;
  if (typeof cause === 'object' && cause !== null) {
    const causeCode = (cause as { code?: string }).code;
    return causeCode === '23503' || causeCode === '23001';
  }
  return false;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function toFarmProfileDto(row: FarmProfileRow): FarmProfileDto {
  return {
    id: row.id,
    farmCode: row.farm_code,
    name: row.name,
    location: row.location,
    timezone: row.timezone,
    totalCapacityLabel: row.total_capacity_label,
    marketRatePerKg: row.market_rate_per_kg !== null ? Number(row.market_rate_per_kg) : null,
    onboardingStatus: row.onboarding_status,
    status: row.status,
    shedCount: Number(row.shed_count),
    activeShedCount: Number(row.active_shed_count),
    totalShedCapacity: Number(row.total_shed_capacity ?? 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toMemberDto(row: TenantMemberRow): TenantMemberDto {
  let effectiveStatus: 'active' | 'revoked' | 'expired' = 'active';
  if (row.status === 'revoked' || row.user_status === 'deactivated') {
    effectiveStatus = 'revoked';
  } else if (row.advisor_expires_at && new Date(row.advisor_expires_at).getTime() <= Date.now()) {
    effectiveStatus = 'expired';
  }

  return {
    membershipId: row.membership_id,
    userId: row.user_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    effectiveStatus,
    assignedScope: row.assigned_scope,
    advisorExpiresAt: toIsoOrNull(row.advisor_expires_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toShedDto(row: ShedDetailRow): ShedDto {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    capacity: row.capacity,
    status: row.status,
    ventilationMode: row.ventilation_mode,
    notes: row.notes,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toAuditDto(row: AuditEventQueryRow): AuditEventDto {
  return {
    id: row.id,
    action: row.action,
    outcome: row.outcome,
    targetEntity: row.target_entity,
    targetId: row.target_id,
    actorName: row.actor_name,
    actorIdentifier: row.actor_email ?? row.attempted_identifier,
    requestId: row.request_id,
    metadata: row.metadata ?? {},
    createdAt: toIso(row.created_at),
  };
}

export class TenantService {
  private readonly tenantRepo = new TenantRepository();
  private readonly authRepo: AuthRepository;

  constructor(
    private readonly db: DatabaseClient,
    private readonly config: AppConfig,
  ) {
    this.authRepo = new AuthRepository(db);
  }

  async listUserTenants(auth: AuthenticatedContext): Promise<{
    tenants: MembershipDto[];
    activeTenantId: string | null;
    activeRole: AuthenticatedContext['activeRole'];
  }> {
    const rows = await this.authRepo.getUserMemberships(this.db, auth.userId);
    const tenants: MembershipDto[] = rows.map((row) => ({
      membershipId: row.membership_id,
      tenantId: row.tenant_id,
      farmName: row.tenant_name,
      location: row.tenant_location,
      timezone: row.tenant_timezone,
      onboardingStatus: row.onboarding_status,
      tenantStatus: row.tenant_status,
      role: row.role,
      advisorExpiresAt: toIsoOrNull(row.advisor_expires_at),
      shedCount: Number(row.shed_count),
    }));

    return {
      tenants,
      activeTenantId: auth.activeTenantId,
      activeRole: auth.activeRole,
    };
  }

  async switchTenant(auth: AuthenticatedContext, targetTenantId: string, meta: RequestMetadata) {
    const memberships = await this.authRepo.getUserMemberships(this.db, auth.userId);
    const target = memberships.find((m) => m.tenant_id === targetTenantId);

    // Never trust client tenant ID alone — deny without leaking whether tenant exists.
    if (!target) {
      await this.authRepo.writeAuditEvent(this.db, {
        tenantId: auth.activeTenantId,
        actorUserId: auth.userId,
        action: 'tenant.switch_denied',
        outcome: 'denied',
        targetEntity: 'tenant',
        targetId: targetTenantId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new ForbiddenError('You do not have active membership in the selected farm workspace', 'TENANT_ACCESS_DENIED');
    }

    await this.db.withTenantTransaction(target.tenant_id, async (client) => {
      await this.authRepo.updateSessionActiveTenant(client, auth.sessionId, target.tenant_id);
      await this.authRepo.writeAuditEvent(client, {
        tenantId: target.tenant_id,
        actorUserId: auth.userId,
        action: 'tenant.switched',
        outcome: 'success',
        targetEntity: 'tenant',
        targetId: target.tenant_id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { previousTenantId: auth.activeTenantId, role: target.role },
      });
    });

    const { token: accessToken, expiresInSeconds } = await signAccessToken(this.config.auth, {
      userId: auth.userId,
      sessionId: auth.sessionId,
      activeTenantId: target.tenant_id,
      activeRole: target.role,
    });

    return {
      accessToken,
      expiresInSeconds,
      activeTenantId: target.tenant_id,
      activeRole: target.role,
      permissions: getPermissionsForRole(target.role),
    };
  }

  getPermissions(auth: AuthenticatedContext) {
    return {
      activeTenantId: auth.activeTenantId,
      activeRole: auth.activeRole,
      permissions: getPermissionsForRole(auth.activeRole),
    };
  }

  async getCurrentFarmProfile(auth: AuthenticatedContext): Promise<FarmProfileDto> {
    const tenantId = auth.activeTenantId!;
    const row = await this.db.withTenantTransaction(tenantId, (client) =>
      this.tenantRepo.getFarmProfile(client, tenantId),
    );
    if (!row) {
      throw new NotFoundError('Farm workspace not found');
    }
    return toFarmProfileDto(row);
  }

  async updateCurrentFarmProfile(
    auth: AuthenticatedContext,
    input: UpdateFarmProfileInput,
    meta: RequestMetadata,
  ): Promise<FarmProfileDto> {
    const tenantId = auth.activeTenantId!;
    return this.db.withTenantTransaction(tenantId, async (client) => {
      const before = await this.tenantRepo.getFarmProfile(client, tenantId);
      if (!before) {
        throw new NotFoundError('Farm workspace not found');
      }

      await this.tenantRepo.updateFarmProfile(client, tenantId, input);
      const after = await this.tenantRepo.getFarmProfile(client, tenantId);
      if (!after) {
        throw new NotFoundError('Farm workspace not found');
      }

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'farm.updated',
        outcome: 'success',
        targetEntity: 'tenant',
        targetId: tenantId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: {
          oldValues: {
            name: before.name,
            location: before.location,
            timezone: before.timezone,
            totalCapacityLabel: before.total_capacity_label,
            marketRatePerKg: before.market_rate_per_kg !== null ? Number(before.market_rate_per_kg) : null,
          },
          newValues: {
            name: after.name,
            location: after.location,
            timezone: after.timezone,
            totalCapacityLabel: after.total_capacity_label,
            marketRatePerKg: after.market_rate_per_kg !== null ? Number(after.market_rate_per_kg) : null,
          },
        },
      });

      return toFarmProfileDto(after);
    });
  }

  async listMembers(auth: AuthenticatedContext): Promise<TenantMemberDto[]> {
    const tenantId = auth.activeTenantId!;
    const rows = await this.db.withTenantTransaction(tenantId, (client) =>
      this.tenantRepo.listMembers(client, tenantId),
    );
    return rows.map(toMemberDto);
  }

  async updateMember(
    auth: AuthenticatedContext,
    membershipId: string,
    input: UpdateMemberInput,
    meta: RequestMetadata,
  ): Promise<TenantMemberDto> {
    if (!isUuid(membershipId)) {
      throw new NotFoundError('Membership not found');
    }

    const tenantId = auth.activeTenantId!;
    const advisorExpiresAt =
      input.advisorExpiresAt === undefined
        ? undefined
        : input.advisorExpiresAt === null
        ? null
        : new Date(input.advisorExpiresAt);

    if (advisorExpiresAt && input.status !== 'revoked' && advisorExpiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Advisor expiry date must be in the future', {
        fields: { advisorExpiresAt: 'Choose a future date and time' },
      });
    }

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const existing = await this.tenantRepo.findMemberById(client, tenantId, membershipId);
      if (!existing) {
        throw new NotFoundError('Membership not found');
      }

      const nextRole = input.role ?? existing.role;
      const nextStatus = input.status ?? existing.status;

      // Invariant: a tenant must retain at least one active Owner.
      if (existing.role === 'Owner' && existing.status === 'active' && (nextRole !== 'Owner' || nextStatus !== 'active')) {
        const activeOwners = await this.tenantRepo.countActiveOwners(client, tenantId);
        if (activeOwners <= 1) {
          throw new ConflictError(
            'Cannot demote or revoke the last active Owner of the farm workspace.',
            'LAST_OWNER_PROTECTED',
          );
        }
      }

      const updated = await this.tenantRepo.updateMember(client, tenantId, membershipId, {
        role: input.role,
        assignedScope: input.assignedScope,
        status: input.status,
        advisorExpiresAt,
      });

      if (!updated) {
        throw new NotFoundError('Membership not found');
      }

      // Immediately terminate active tenant sessions when revoking access (FR-RBAC-01 / FR-RBAC-04)
      if (nextStatus === 'revoked') {
        await this.tenantRepo.revokeUserSessionsForTenant(client, existing.user_id, tenantId, 'membership_revoked');
      }

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: nextStatus === 'revoked' && existing.status === 'active' ? 'membership.revoked' : 'membership.updated',
        outcome: 'success',
        targetEntity: 'tenant_membership',
        targetId: membershipId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: {
          targetUserId: existing.user_id,
          oldRole: existing.role,
          newRole: updated.role,
          oldStatus: existing.status,
          newStatus: updated.status,
          oldScope: existing.assigned_scope,
          newScope: updated.assigned_scope,
          reason: input.reason ?? null,
        },
      });

      return toMemberDto(updated);
    });
  }

  async revokeAdvisorAccess(
    auth: AuthenticatedContext,
    membershipId: string,
    reason: string | undefined,
    meta: RequestMetadata,
  ): Promise<TenantMemberDto> {
    if (!isUuid(membershipId)) {
      throw new NotFoundError('Advisor membership not found');
    }
    const tenantId = auth.activeTenantId!;

    return this.db.withTenantTransaction(tenantId, async (client) => {
      const existing = await this.tenantRepo.findMemberById(client, tenantId, membershipId);
      if (!existing) {
        throw new NotFoundError('Advisor membership not found');
      }
      if (existing.role !== 'Advisor') {
        throw new BadRequestError('Selected member is not an Advisor', undefined, 'NOT_AN_ADVISOR');
      }

      const updated = await this.tenantRepo.updateMember(client, tenantId, membershipId, {
        status: 'revoked',
        advisorExpiresAt: new Date(),
      });
      await this.tenantRepo.revokeUserSessionsForTenant(client, existing.user_id, tenantId, 'advisor_revoked');

      await this.authRepo.writeAuditEvent(client, {
        tenantId,
        actorUserId: auth.userId,
        action: 'advisor.revoked',
        outcome: 'success',
        targetEntity: 'tenant_membership',
        targetId: membershipId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { targetUserId: existing.user_id, reason: reason ?? null },
      });

      return toMemberDto(updated!);
    });
  }

  async listAuditEvents(
    auth: AuthenticatedContext,
    query: {
      search?: string;
      action?: string;
      outcome?: 'success' | 'failure' | 'denied';
      limit?: number;
      offset?: number;
    },
  ): Promise<{ events: AuditEventDto[]; total: number; limit: number; offset: number }> {
    const tenantId = auth.activeTenantId!;
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);

    const { events, total } = await this.db.withTenantTransaction(tenantId, (client) =>
      this.tenantRepo.listAuditEvents(client, tenantId, {
        search: query.search,
        action: query.action,
        outcome: query.outcome,
        limit,
        offset,
      }),
    );

    return {
      events: events.map(toAuditDto),
      total,
      limit,
      offset,
    };
  }

  async listSheds(auth: AuthenticatedContext, status?: 'active' | 'inactive'): Promise<ShedDto[]> {
    const tenantId = auth.activeTenantId!;
    const rows = await this.db.withTenantTransaction(tenantId, (client) =>
      this.tenantRepo.listSheds(client, tenantId, status),
    );
    return rows.map(toShedDto);
  }

  async getShedById(auth: AuthenticatedContext, shedId: string): Promise<ShedDto> {
    if (!isUuid(shedId)) {
      throw new NotFoundError('Shed not found');
    }
    const tenantId = auth.activeTenantId!;
    const row = await this.db.withTenantTransaction(tenantId, (client) =>
      this.tenantRepo.findShedById(client, tenantId, shedId),
    );
    if (!row) {
      throw new NotFoundError('Shed not found');
    }
    return toShedDto(row);
  }

  async createShed(auth: AuthenticatedContext, input: CreateShedInput, meta: RequestMetadata): Promise<ShedDto> {
    const tenantId = auth.activeTenantId!;
    try {
      return await this.db.withTenantTransaction(tenantId, async (client) => {
        const created = await this.tenantRepo.createShed(client, {
          tenantId,
          name: input.name,
          capacity: input.capacity,
          ventilationMode: input.ventilationMode,
          notes: input.notes ?? null,
        });

        await this.authRepo.writeAuditEvent(client, {
          tenantId,
          actorUserId: auth.userId,
          action: 'shed.created',
          outcome: 'success',
          targetEntity: 'shed',
          targetId: created.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { name: created.name, capacity: created.capacity },
        });

        return toShedDto(created);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError('A shed with that name already exists within this farm.', 'SHED_NAME_EXISTS', {
          fields: { name: 'Shed name must be unique within the farm' },
        });
      }
      throw error;
    }
  }

  async updateShed(
    auth: AuthenticatedContext,
    shedId: string,
    input: UpdateShedInput,
    meta: RequestMetadata,
  ): Promise<ShedDto> {
    if (!isUuid(shedId)) {
      throw new NotFoundError('Shed not found');
    }
    const tenantId = auth.activeTenantId!;

    try {
      return await this.db.withTenantTransaction(tenantId, async (client) => {
        const before = await this.tenantRepo.findShedById(client, tenantId, shedId);
        if (!before) {
          throw new NotFoundError('Shed not found');
        }

        const updated = await this.tenantRepo.updateShed(client, tenantId, shedId, input);
        if (!updated) {
          throw new NotFoundError('Shed not found');
        }

        await this.authRepo.writeAuditEvent(client, {
          tenantId,
          actorUserId: auth.userId,
          action: 'shed.updated',
          outcome: 'success',
          targetEntity: 'shed',
          targetId: shedId,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: {
            oldValues: { name: before.name, capacity: before.capacity, status: before.status },
            newValues: { name: updated.name, capacity: updated.capacity, status: updated.status },
          },
        });

        return toShedDto(updated);
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError('A shed with that name already exists within this farm.', 'SHED_NAME_EXISTS', {
          fields: { name: 'Shed name must be unique within the farm' },
        });
      }
      throw error;
    }
  }

  async deleteShed(auth: AuthenticatedContext, shedId: string, meta: RequestMetadata): Promise<void> {
    if (!isUuid(shedId)) {
      throw new NotFoundError('Shed not found');
    }
    const tenantId = auth.activeTenantId!;

    try {
      await this.db.withTenantTransaction(tenantId, async (client) => {
        const existing = await this.tenantRepo.findShedById(client, tenantId, shedId);
        if (!existing) {
          throw new NotFoundError('Shed not found');
        }

        const hasActiveBatches = await this.tenantRepo.hasActiveBatchesInShed(client, tenantId, shedId);
        if (hasActiveBatches) {
          throw new ConflictError(
            'Cannot delete a shed that has planned or active batches. Deactivate it instead.',
            'SHED_HAS_ACTIVE_BATCHES',
          );
        }

        const hasHistoricalBatches = await this.tenantRepo.hasAnyBatchesInShed(client, tenantId, shedId);
        if (hasHistoricalBatches) {
          throw new ConflictError(
            'Cannot delete a shed referenced by historical batches. Deactivate it instead to preserve batch history.',
            'SHED_HAS_HISTORICAL_BATCHES',
          );
        }

        const deleted = await this.tenantRepo.deleteShed(client, tenantId, shedId);
        if (!deleted) {
          throw new NotFoundError('Shed not found');
        }

        await this.authRepo.writeAuditEvent(client, {
          tenantId,
          actorUserId: auth.userId,
          action: 'shed.deleted',
          outcome: 'success',
          targetEntity: 'shed',
          targetId: shedId,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { name: existing.name, capacity: existing.capacity },
        });
      });
    } catch (error) {
      if (isPgForeignKeyViolation(error)) {
        throw new ConflictError(
          'Cannot delete a shed referenced by historical batches. Deactivate it instead to preserve batch history.',
          'SHED_HAS_HISTORICAL_BATCHES',
        );
      }
      throw error;
    }
  }
}
