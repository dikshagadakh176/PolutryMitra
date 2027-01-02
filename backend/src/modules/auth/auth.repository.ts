import type { QueryResult, QueryResultRow } from 'pg';
import type {
  AuthSessionRow,
  MembershipSummaryRow,
  RoleType,
  ShedRow,
  StaffInvitationRow,
  TenantRow,
  UserRow,
  VerificationTokenRow,
} from './auth.types.js';

export interface Queryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
}

export interface AuditEventInput {
  tenantId?: string | null;
  actorUserId?: string | null;
  attemptedIdentifier?: string | null;
  action: string;
  outcome: 'success' | 'failure' | 'denied';
  targetEntity: string;
  targetId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export class AuthRepository {
  constructor(private readonly db: Queryable) {}

  async findUserById(db: Queryable, userId: string): Promise<UserRow | null> {
    const result = await db.query<UserRow>('SELECT * FROM users WHERE id = $1 LIMIT 1', [userId]);
    return result.rows[0] ?? null;
  }

  async findUserByEmail(db: Queryable, email: string): Promise<UserRow | null> {
    const result = await db.query<UserRow>(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email],
    );
    return result.rows[0] ?? null;
  }

  async findUserByPhone(db: Queryable, phone: string): Promise<UserRow | null> {
    const result = await db.query<UserRow>('SELECT * FROM users WHERE phone = $1 LIMIT 1', [phone]);
    return result.rows[0] ?? null;
  }

  async findUserByIdentifier(db: Queryable, identifier: string): Promise<UserRow | null> {
    if (identifier.includes('@')) {
      return this.findUserByEmail(db, identifier);
    }
    return this.findUserByPhone(db, identifier);
  }

  async createUser(
    db: Queryable,
    input: {
      email: string | null;
      phone: string | null;
      fullName: string;
      passwordHash: string;
      preferredLanguage: 'en' | 'mr';
      acceptedTermsVersion: string | null;
      acceptedTermsAt: Date | null;
      privacyNoticeVersion: string | null;
      privacyAcceptedAt: Date | null;
      isEmailVerified?: boolean;
    },
  ): Promise<UserRow> {
    const result = await db.query<UserRow>(
      `INSERT INTO users (
        email, phone, full_name, password_hash, preferred_language,
        accepted_terms_version, accepted_terms_at,
        privacy_notice_version, privacy_accepted_at,
        is_email_verified
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [
        input.email,
        input.phone,
        input.fullName,
        input.passwordHash,
        input.preferredLanguage,
        input.acceptedTermsVersion,
        input.acceptedTermsAt,
        input.privacyNoticeVersion,
        input.privacyAcceptedAt,
        input.isEmailVerified ?? false,
      ],
    );
    return result.rows[0]!;
  }

  async recordFailedLogin(
    db: Queryable,
    userId: string,
    attempts: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    await db.query(
      `UPDATE users
       SET failed_login_attempts = $2, locked_until = $3, updated_at = NOW()
       WHERE id = $1`,
      [userId, attempts, lockedUntil],
    );
  }

  async recordSuccessfulLogin(db: Queryable, userId: string): Promise<UserRow> {
    const result = await db.query<UserRow>(
      `UPDATE users
       SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [userId],
    );
    return result.rows[0]!;
  }

  async markEmailVerified(db: Queryable, userId: string): Promise<UserRow> {
    const result = await db.query<UserRow>(
      `UPDATE users
       SET is_email_verified = TRUE, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [userId],
    );
    return result.rows[0]!;
  }

  async updatePasswordHash(db: Queryable, userId: string, passwordHash: string): Promise<void> {
    await db.query(
      `UPDATE users
       SET password_hash = $2, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW()
       WHERE id = $1`,
      [userId, passwordHash],
    );
  }

  async updateTermsAcceptance(
    db: Queryable,
    userId: string,
    termsVersion: string,
    privacyVersion: string,
  ): Promise<UserRow> {
    const result = await db.query<UserRow>(
      `UPDATE users
       SET accepted_terms_version = $2,
           accepted_terms_at = NOW(),
           privacy_notice_version = $3,
           privacy_accepted_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [userId, termsVersion, privacyVersion],
    );
    return result.rows[0]!;
  }

  async getUserMemberships(db: Queryable, userId: string): Promise<MembershipSummaryRow[]> {
    const result = await db.query<MembershipSummaryRow>(
      `SELECT
        tm.id AS membership_id,
        t.id AS tenant_id,
        t.name AS tenant_name,
        t.location AS tenant_location,
        t.timezone AS tenant_timezone,
        t.onboarding_status,
        t.status AS tenant_status,
        tm.role,
        tm.status AS membership_status,
        tm.advisor_expires_at,
        (SELECT COUNT(*) FROM sheds s WHERE s.tenant_id = t.id) AS shed_count
      FROM tenant_memberships tm
      INNER JOIN tenants t ON t.id = tm.tenant_id
      WHERE tm.user_id = $1
        AND tm.status = 'active'
        AND (tm.advisor_expires_at IS NULL OR tm.advisor_expires_at > NOW())
      ORDER BY tm.created_at ASC`,
      [userId],
    );
    return result.rows;
  }

  async createSession(
    db: Queryable,
    input: {
      userId: string;
      activeTenantId: string | null;
      familyId: string;
      tokenHash: string;
      userAgent?: string | null;
      ipAddress?: string | null;
      expiresAt: Date;
    },
  ): Promise<AuthSessionRow> {
    const result = await db.query<AuthSessionRow>(
      `INSERT INTO auth_sessions (
        user_id, active_tenant_id, family_id, token_hash, user_agent, ip_address, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
      [
        input.userId,
        input.activeTenantId,
        input.familyId,
        input.tokenHash,
        input.userAgent ?? null,
        input.ipAddress ?? null,
        input.expiresAt,
      ],
    );
    return result.rows[0]!;
  }

  async findSessionById(db: Queryable, sessionId: string): Promise<AuthSessionRow | null> {
    const result = await db.query<AuthSessionRow>(
      'SELECT * FROM auth_sessions WHERE id = $1 LIMIT 1',
      [sessionId],
    );
    return result.rows[0] ?? null;
  }

  async findSessionByTokenHash(db: Queryable, tokenHash: string): Promise<AuthSessionRow | null> {
    const result = await db.query<AuthSessionRow>(
      'SELECT * FROM auth_sessions WHERE token_hash = $1 LIMIT 1',
      [tokenHash],
    );
    return result.rows[0] ?? null;
  }

  async listActiveSessionsForUser(db: Queryable, userId: string): Promise<AuthSessionRow[]> {
    const result = await db.query<AuthSessionRow>(
      `SELECT * FROM auth_sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY COALESCE(last_used_at, created_at) DESC`,
      [userId],
    );
    return result.rows;
  }

  async markSessionRotated(
    db: Queryable,
    sessionId: string,
    replacedBySessionId: string,
  ): Promise<void> {
    await db.query(
      `UPDATE auth_sessions
       SET revoked_at = NOW(),
           revoked_reason = 'rotated',
           replaced_by_session_id = $2,
           last_used_at = NOW()
       WHERE id = $1`,
      [sessionId, replacedBySessionId],
    );
  }

  async updateSessionActiveTenant(
    db: Queryable,
    sessionId: string,
    tenantId: string,
  ): Promise<void> {
    await db.query(
      `UPDATE auth_sessions
       SET active_tenant_id = $2, last_used_at = NOW()
       WHERE id = $1`,
      [sessionId, tenantId],
    );
  }

  async revokeSessionById(
    db: Queryable,
    sessionId: string,
    userId: string,
    reason: string,
  ): Promise<boolean> {
    const result = await db.query(
      `UPDATE auth_sessions
       SET revoked_at = NOW(), revoked_reason = $3
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [sessionId, userId, reason],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async revokeSessionByTokenHash(db: Queryable, tokenHash: string, reason: string): Promise<AuthSessionRow | null> {
    const result = await db.query<AuthSessionRow>(
      `UPDATE auth_sessions
       SET revoked_at = NOW(), revoked_reason = $2
       WHERE token_hash = $1 AND revoked_at IS NULL
       RETURNING *`,
      [tokenHash, reason],
    );
    return result.rows[0] ?? null;
  }

  async revokeSessionFamily(db: Queryable, familyId: string, reason: string): Promise<void> {
    await db.query(
      `UPDATE auth_sessions
       SET revoked_at = NOW(), revoked_reason = $2
       WHERE family_id = $1 AND revoked_at IS NULL`,
      [familyId, reason],
    );
  }

  async revokeAllSessionsForUser(db: Queryable, userId: string, reason: string): Promise<void> {
    await db.query(
      `UPDATE auth_sessions
       SET revoked_at = NOW(), revoked_reason = $2
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId, reason],
    );
  }

  async invalidateUnusedTokens(
    db: Queryable,
    userId: string,
    purpose: 'email_verify' | 'password_reset',
  ): Promise<void> {
    await db.query(
      `UPDATE verification_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`,
      [userId, purpose],
    );
  }

  async createVerificationToken(
    db: Queryable,
    input: {
      userId: string;
      purpose: 'email_verify' | 'password_reset';
      tokenHash: string;
      expiresAt: Date;
    },
  ): Promise<VerificationTokenRow> {
    const result = await db.query<VerificationTokenRow>(
      `INSERT INTO verification_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [input.userId, input.purpose, input.tokenHash, input.expiresAt],
    );
    return result.rows[0]!;
  }

  async consumeVerificationToken(
    db: Queryable,
    tokenHash: string,
    purpose: 'email_verify' | 'password_reset',
  ): Promise<VerificationTokenRow | null> {
    const result = await db.query<VerificationTokenRow>(
      `UPDATE verification_tokens
       SET used_at = NOW()
       WHERE token_hash = $1
         AND purpose = $2
         AND used_at IS NULL
         AND expires_at > NOW()
       RETURNING *`,
      [tokenHash, purpose],
    );
    return result.rows[0] ?? null;
  }

  async createTenantWithOwner(
    db: Queryable,
    input: {
      name: string;
      location: string;
      timezone: string;
      ownerUserId: string;
      onboardingStatus: 'pending' | 'completed';
    },
  ): Promise<TenantRow> {
    const tenantResult = await db.query<TenantRow>(
      `INSERT INTO tenants (name, location, timezone, onboarding_status, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [input.name, input.location, input.timezone, input.onboardingStatus, input.ownerUserId],
    );
    const tenant = tenantResult.rows[0]!;

    await db.query(
      `INSERT INTO tenant_memberships (tenant_id, user_id, role, status)
       VALUES ($1, $2, 'Owner', 'active')`,
      [tenant.id, input.ownerUserId],
    );

    return tenant;
  }

  async findTenantById(db: Queryable, tenantId: string): Promise<TenantRow | null> {
    const result = await db.query<TenantRow>('SELECT * FROM tenants WHERE id = $1 LIMIT 1', [tenantId]);
    return result.rows[0] ?? null;
  }

  async updateTenantDetails(
    db: Queryable,
    tenantId: string,
    input: { name: string; location: string; timezone: string },
  ): Promise<TenantRow> {
    const result = await db.query<TenantRow>(
      `UPDATE tenants
       SET name = $2, location = $3, timezone = $4, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [tenantId, input.name, input.location, input.timezone],
    );
    return result.rows[0]!;
  }

  async markTenantOnboardingCompleted(db: Queryable, tenantId: string): Promise<TenantRow> {
    const result = await db.query<TenantRow>(
      `UPDATE tenants
       SET onboarding_status = 'completed', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [tenantId],
    );
    return result.rows[0]!;
  }

  async listShedsForTenant(db: Queryable, tenantId: string): Promise<ShedRow[]> {
    const result = await db.query<ShedRow>(
      `SELECT id, tenant_id, name, capacity, status, created_at
       FROM sheds
       WHERE tenant_id = $1
       ORDER BY created_at ASC`,
      [tenantId],
    );
    return result.rows;
  }

  async createShed(
    db: Queryable,
    input: { tenantId: string; name: string; capacity: number },
  ): Promise<ShedRow> {
    const result = await db.query<ShedRow>(
      `INSERT INTO sheds (tenant_id, name, capacity, status)
       VALUES ($1, $2, $3, 'active')
       RETURNING id, tenant_id, name, capacity, status, created_at`,
      [input.tenantId, input.name, input.capacity],
    );
    return result.rows[0]!;
  }

  async createInvitation(
    db: Queryable,
    input: {
      tenantId: string;
      invitedBy: string;
      email: string;
      role: Exclude<RoleType, 'Owner'>;
      tokenHash: string;
      advisorExpiresAt: Date | null;
      expiresAt: Date;
    },
  ): Promise<StaffInvitationRow> {
    const result = await db.query<StaffInvitationRow>(
      `INSERT INTO staff_invitations (
        tenant_id, invited_by, email, role, token_hash, advisor_expires_at, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
      [
        input.tenantId,
        input.invitedBy,
        input.email,
        input.role,
        input.tokenHash,
        input.advisorExpiresAt,
        input.expiresAt,
      ],
    );
    return result.rows[0]!;
  }

  async findInvitationByTokenHash(db: Queryable, tokenHash: string): Promise<StaffInvitationRow | null> {
    const result = await db.query<StaffInvitationRow>(
      `SELECT si.*, t.name AS tenant_name
       FROM staff_invitations si
       INNER JOIN tenants t ON t.id = si.tenant_id
       WHERE si.token_hash = $1
       LIMIT 1`,
      [tokenHash],
    );
    return result.rows[0] ?? null;
  }

  async listInvitationsForTenant(db: Queryable, tenantId: string): Promise<StaffInvitationRow[]> {
    const result = await db.query<StaffInvitationRow>(
      `SELECT id, tenant_id, invited_by, email, role, token_hash, advisor_expires_at, expires_at, accepted_at, accepted_by, revoked_at, created_at
       FROM staff_invitations
       WHERE tenant_id = $1
       ORDER BY created_at DESC`,
      [tenantId],
    );
    return result.rows;
  }

  async revokeInvitation(db: Queryable, invitationId: string, tenantId: string): Promise<boolean> {
    const result = await db.query(
      `UPDATE staff_invitations
       SET revoked_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
      [invitationId, tenantId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async consumeInvitation(
    db: Queryable,
    invitationId: string,
    acceptedByUserId: string,
  ): Promise<StaffInvitationRow | null> {
    const result = await db.query<StaffInvitationRow>(
      `UPDATE staff_invitations
       SET accepted_at = NOW(), accepted_by = $2
       WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
       RETURNING *`,
      [invitationId, acceptedByUserId],
    );
    return result.rows[0] ?? null;
  }

  async upsertMembership(
    db: Queryable,
    input: {
      tenantId: string;
      userId: string;
      role: RoleType;
      advisorExpiresAt: Date | null;
    },
  ): Promise<void> {
    await db.query(
      `INSERT INTO tenant_memberships (tenant_id, user_id, role, status, advisor_expires_at)
       VALUES ($1, $2, $3, 'active', $4)
       ON CONFLICT (tenant_id, user_id)
       DO UPDATE SET role = EXCLUDED.role,
                     status = 'active',
                     advisor_expires_at = EXCLUDED.advisor_expires_at,
                     updated_at = NOW()`,
      [input.tenantId, input.userId, input.role, input.advisorExpiresAt],
    );
  }

  async writeAuditEvent(db: Queryable, event: AuditEventInput): Promise<void> {
    await db.query(
      `INSERT INTO audit_events (
        tenant_id, actor_user_id, attempted_identifier, action, outcome,
        target_entity, target_id, request_id, ip_address, user_agent, metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        event.tenantId ?? null,
        event.actorUserId ?? null,
        event.attemptedIdentifier ?? null,
        event.action,
        event.outcome,
        event.targetEntity,
        event.targetId ?? null,
        event.requestId ?? null,
        event.ipAddress ?? null,
        event.userAgent ?? null,
        JSON.stringify(event.metadata ?? {}),
      ],
    );
  }

  get defaultDb(): Queryable {
    return this.db;
  }
}
