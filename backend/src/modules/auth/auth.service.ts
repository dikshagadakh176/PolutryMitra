import crypto from 'node:crypto';
import type { DatabaseClient } from '../../database/client.js';
import type { AppConfig } from '../../config/env.js';
import type { Logger } from '../../common/logger.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  GoneError,
  NotFoundError,
  UnauthorizedError,
} from '../../common/errors.js';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  maskIdentifier,
  normalizeEmail,
  normalizePhone,
  signAccessToken,
  verifyPassword,
} from './auth.crypto.js';
import type { AuthNotificationSender } from './auth.notifications.js';
import { AuthRepository, type Queryable } from './auth.repository.js';
import type {
  AcceptInvitationInput,
  CreateInvitationInput,
  LoginInput,
  OnboardingFarmInput,
  OnboardingShedInput,
  RegisterInput,
} from './auth.schema.js';
import type {
  AuthenticatedContext,
  MembershipDto,
  MembershipSummaryRow,
  OnboardingStatusDto,
  PublicUserDto,
  RequestMetadata,
  RoleType,
  StaffInvitationRow,
  UserRow,
} from './auth.types.js';

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toPublicUser(user: UserRow): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.full_name,
    isEmailVerified: user.is_email_verified,
    isPhoneVerified: user.is_phone_verified,
    status: user.status,
    preferredLanguage: user.preferred_language,
    acceptedTermsVersion: user.accepted_terms_version,
    acceptedTermsAt: toIsoOrNull(user.accepted_terms_at),
    privacyNoticeVersion: user.privacy_notice_version,
    privacyAcceptedAt: toIsoOrNull(user.privacy_accepted_at),
    lastLoginAt: toIsoOrNull(user.last_login_at),
    createdAt: toIsoOrNull(user.created_at)!,
  };
}

function toMembershipDto(row: MembershipSummaryRow): MembershipDto {
  return {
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
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}

export interface AuthSessionResult {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: PublicUserDto;
  memberships: MembershipDto[];
  activeTenantId: string | null;
  activeRole: RoleType | null;
  onboarding: OnboardingStatusDto;
}

export class AuthService {
  private readonly repo: AuthRepository;

  constructor(
    private readonly db: DatabaseClient,
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly notifications: AuthNotificationSender,
  ) {
    this.repo = new AuthRepository(db);
  }

  private async issueSession(
    db: Queryable,
    user: UserRow,
    meta: RequestMetadata,
    options?: {
      familyId?: string;
      preferredTenantId?: string | null;
    },
  ): Promise<{
    accessToken: string;
    expiresInSeconds: number;
    refreshToken: string;
    refreshExpiresAt: Date;
    activeTenantId: string | null;
    activeRole: RoleType | null;
    memberships: MembershipDto[];
    sessionId: string;
  }> {
    const membershipRows = await this.repo.getUserMemberships(db, user.id);
    const memberships = membershipRows.map(toMembershipDto);
    const selectedMembership =
      (options?.preferredTenantId
        ? memberships.find((m) => m.tenantId === options.preferredTenantId)
        : undefined) ?? memberships[0] ?? null;

    const activeTenantId = selectedMembership?.tenantId ?? null;
    const activeRole = selectedMembership?.role ?? null;
    const familyId = options?.familyId ?? crypto.randomUUID();
    const refreshToken = generateOpaqueToken(48);
    const refreshTokenHash = hashToken(refreshToken);
    const refreshExpiresAt = new Date(
      Date.now() + this.config.auth.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    );

    const session = await this.repo.createSession(db, {
      userId: user.id,
      activeTenantId,
      familyId,
      tokenHash: refreshTokenHash,
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
      ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
      expiresAt: refreshExpiresAt,
    });

    const { token: accessToken, expiresInSeconds } = await signAccessToken(this.config.auth, {
      userId: user.id,
      sessionId: session.id,
      activeTenantId,
      activeRole,
    });

    return {
      accessToken,
      expiresInSeconds,
      refreshToken,
      refreshExpiresAt,
      activeTenantId,
      activeRole,
      memberships,
      sessionId: session.id,
    };
  }

  private async buildOnboardingStatus(
    db: Queryable,
    user: UserRow,
    activeTenantId: string | null,
  ): Promise<OnboardingStatusDto> {
    const needsTerms =
      user.accepted_terms_version !== this.config.auth.currentTermsVersion ||
      user.privacy_notice_version !== this.config.auth.currentPrivacyVersion ||
      !user.accepted_terms_at;

    const memberships = await this.repo.getUserMemberships(db, user.id);
    const activeMembership =
      (activeTenantId ? memberships.find((m) => m.tenant_id === activeTenantId) : undefined) ??
      memberships[0] ??
      null;

    if (!activeMembership) {
      return {
        needsTerms,
        needsFarm: true,
        needsShed: true,
        completed: false,
        currentTermsVersion: this.config.auth.currentTermsVersion,
        currentPrivacyVersion: this.config.auth.currentPrivacyVersion,
        tenant: null,
        sheds: [],
      };
    }

    const sheds = await this.repo.listShedsForTenant(db, activeMembership.tenant_id);
    const needsShed = sheds.length === 0;
    const completed = !needsTerms && !needsShed && activeMembership.onboarding_status === 'completed';

    return {
      needsTerms,
      needsFarm: false,
      needsShed,
      completed,
      currentTermsVersion: this.config.auth.currentTermsVersion,
      currentPrivacyVersion: this.config.auth.currentPrivacyVersion,
      tenant: {
        id: activeMembership.tenant_id,
        name: activeMembership.tenant_name,
        location: activeMembership.tenant_location,
        timezone: activeMembership.tenant_timezone,
        onboardingStatus: activeMembership.onboarding_status,
      },
      sheds: sheds.map((shed) => ({
        id: shed.id,
        name: shed.name,
        capacity: shed.capacity,
        status: shed.status,
      })),
    };
  }

  private async createAndSendEmailVerification(
    db: Queryable,
    user: UserRow,
  ): Promise<void> {
    if (!user.email) return;

    await this.repo.invalidateUnusedTokens(db, user.id, 'email_verify');
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + this.config.auth.emailVerifyTtlHours * 60 * 60 * 1000);

    await this.repo.createVerificationToken(db, {
      userId: user.id,
      purpose: 'email_verify',
      tokenHash: hashToken(rawToken),
      expiresAt,
    });

    const verifyUrl = `${this.config.appPublicUrl}/?verifyToken=${encodeURIComponent(rawToken)}`;
    await this.notifications.sendVerificationEmail({
      email: user.email,
      fullName: user.full_name,
      token: rawToken,
      verifyUrl,
      expiresAt,
    });
  }

  async register(input: RegisterInput, meta: RequestMetadata): Promise<AuthSessionResult> {
    const email = input.email ? normalizeEmail(input.email) : null;
    const phone = input.phone ? normalizePhone(input.phone) : null;
    const termsVersion = input.termsVersion ?? this.config.auth.currentTermsVersion;
    const privacyVersion = input.privacyVersion ?? this.config.auth.currentPrivacyVersion;

    const passwordHash = await hashPassword(input.password);
    const now = new Date();

    try {
      const result = await this.db.withTransaction(async (client) => {
        if (email) {
          const existingEmail = await this.repo.findUserByEmail(client, email);
          if (existingEmail) {
            throw new ConflictError(
              'An account with this email address already exists',
              'ACCOUNT_ALREADY_EXISTS',
              { fields: { email: 'Email is already registered' } },
            );
          }
        }
        if (phone) {
          const existingPhone = await this.repo.findUserByPhone(client, phone);
          if (existingPhone) {
            throw new ConflictError(
              'An account with this phone number already exists',
              'ACCOUNT_ALREADY_EXISTS',
              { fields: { phone: 'Phone number is already registered' } },
            );
          }
        }

        const user = await this.repo.createUser(client, {
          email,
          phone,
          fullName: input.fullName,
          passwordHash,
          preferredLanguage: input.preferredLanguage,
          acceptedTermsVersion: termsVersion,
          acceptedTermsAt: now,
          privacyNoticeVersion: privacyVersion,
          privacyAcceptedAt: now,
        });

        await this.repo.writeAuditEvent(client, {
          actorUserId: user.id,
          attemptedIdentifier: maskIdentifier(email ?? phone ?? ''),
          action: 'auth.register',
          outcome: 'success',
          targetEntity: 'user',
          targetId: user.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { termsVersion, privacyVersion },
        });

        const session = await this.issueSession(client, user, meta);
        const onboarding = await this.buildOnboardingStatus(client, user, session.activeTenantId);
        return { user, session, onboarding };
      });

      if (result.user.email) {
        try {
          await this.createAndSendEmailVerification(this.db, result.user);
        } catch (notifyError) {
          this.logger.warn('Failed to send verification email after registration', {
            userId: result.user.id,
            error: notifyError,
          });
        }
      }

      return {
        accessToken: result.session.accessToken,
        expiresInSeconds: result.session.expiresInSeconds,
        refreshToken: result.session.refreshToken,
        refreshExpiresAt: result.session.refreshExpiresAt,
        user: toPublicUser(result.user),
        memberships: result.session.memberships,
        activeTenantId: result.session.activeTenantId,
        activeRole: result.session.activeRole,
        onboarding: result.onboarding,
      };
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError(
          'An account with this email address or phone number already exists',
          'ACCOUNT_ALREADY_EXISTS',
        );
      }
      throw error;
    }
  }

  async login(input: LoginInput, meta: RequestMetadata): Promise<AuthSessionResult> {
    const rawIdentifier = input.identifier.trim();
    const normalizedIdentifier = rawIdentifier.includes('@')
      ? normalizeEmail(rawIdentifier)
      : normalizePhone(rawIdentifier);
    const masked = maskIdentifier(normalizedIdentifier);

    const user = await this.repo.findUserByIdentifier(this.db, normalizedIdentifier);

    if (!user) {
      await this.repo.writeAuditEvent(this.db, {
        attemptedIdentifier: masked,
        action: 'auth.login',
        outcome: 'failure',
        targetEntity: 'user',
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'unknown_identifier' },
      });
      throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
    }

    if (user.status === 'deactivated') {
      await this.repo.writeAuditEvent(this.db, {
        actorUserId: user.id,
        attemptedIdentifier: masked,
        action: 'auth.login',
        outcome: 'denied',
        targetEntity: 'user',
        targetId: user.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'account_deactivated' },
      });
      throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      await this.repo.writeAuditEvent(this.db, {
        actorUserId: user.id,
        attemptedIdentifier: masked,
        action: 'auth.login',
        outcome: 'denied',
        targetEntity: 'user',
        targetId: user.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'account_locked' },
      });
      throw new ForbiddenError(
        'Account temporarily locked due to repeated failed sign-in attempts. Please try again later or reset your password.',
        'ACCOUNT_LOCKED',
      );
    }

    const passwordValid = await verifyPassword(user.password_hash, input.password);
    if (!passwordValid) {
      const nextAttempts = user.failed_login_attempts + 1;
      const shouldLock = nextAttempts >= this.config.auth.maxFailedLoginAttempts;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + this.config.auth.loginLockoutMinutes * 60 * 1000)
        : null;

      await this.repo.recordFailedLogin(this.db, user.id, nextAttempts, lockedUntil);
      await this.repo.writeAuditEvent(this.db, {
        actorUserId: user.id,
        attemptedIdentifier: masked,
        action: 'auth.login',
        outcome: 'failure',
        targetEntity: 'user',
        targetId: user.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'invalid_password', failedAttempts: nextAttempts, locked: shouldLock },
      });
      throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
    }

    const result = await this.db.withTransaction(async (client) => {
      const updatedUser = await this.repo.recordSuccessfulLogin(client, user.id);
      const session = await this.issueSession(client, updatedUser, meta);
      const onboarding = await this.buildOnboardingStatus(client, updatedUser, session.activeTenantId);

      await this.repo.writeAuditEvent(client, {
        tenantId: session.activeTenantId,
        actorUserId: updatedUser.id,
        attemptedIdentifier: masked,
        action: 'auth.login',
        outcome: 'success',
        targetEntity: 'auth_session',
        targetId: session.sessionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return { user: updatedUser, session, onboarding };
    });

    return {
      accessToken: result.session.accessToken,
      expiresInSeconds: result.session.expiresInSeconds,
      refreshToken: result.session.refreshToken,
      refreshExpiresAt: result.session.refreshExpiresAt,
      user: toPublicUser(result.user),
      memberships: result.session.memberships,
      activeTenantId: result.session.activeTenantId,
      activeRole: result.session.activeRole,
      onboarding: result.onboarding,
    };
  }

  async refresh(rawRefreshToken: string | undefined, meta: RequestMetadata): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is missing', 'INVALID_REFRESH_TOKEN');
    }

    const tokenHash = hashToken(rawRefreshToken);

    const outcome = await this.db.withTransaction(async (client) => {
      const existing = await this.repo.findSessionByTokenHash(client, tokenHash);
      if (!existing) {
        return { kind: 'invalid' as const };
      }

      // Reuse detection: if a rotated/revoked token is replayed, revoke its entire family immediately.
      if (existing.revoked_at) {
        await this.repo.revokeSessionFamily(client, existing.family_id, 'refresh_token_reuse');
        await this.repo.writeAuditEvent(client, {
          tenantId: existing.active_tenant_id,
          actorUserId: existing.user_id,
          action: 'auth.refresh_reuse_detected',
          outcome: 'denied',
          targetEntity: 'auth_session',
          targetId: existing.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
        return { kind: 'reused' as const };
      }

      if (new Date(existing.expires_at).getTime() <= Date.now()) {
        await this.repo.revokeSessionFamily(client, existing.family_id, 'expired');
        return { kind: 'expired' as const };
      }

      const user = await this.repo.findUserById(client, existing.user_id);
      if (!user || user.status === 'deactivated') {
        await this.repo.revokeSessionFamily(client, existing.family_id, 'user_deactivated');
        return { kind: 'invalid' as const };
      }

      const session = await this.issueSession(client, user, meta, {
        familyId: existing.family_id,
        preferredTenantId: existing.active_tenant_id,
      });
      await this.repo.markSessionRotated(client, existing.id, session.sessionId);
      const onboarding = await this.buildOnboardingStatus(client, user, session.activeTenantId);

      return { kind: 'ok' as const, user, session, onboarding };
    });

    if (outcome.kind === 'reused') {
      throw new UnauthorizedError(
        'Session security alert: refresh token reuse detected. Please sign in again.',
        'REFRESH_TOKEN_REUSED',
      );
    }
    if (outcome.kind === 'expired') {
      throw new UnauthorizedError('Session has expired. Please sign in again.', 'SESSION_EXPIRED');
    }
    if (outcome.kind === 'invalid') {
      throw new UnauthorizedError('Invalid session token', 'INVALID_REFRESH_TOKEN');
    }

    return {
      accessToken: outcome.session.accessToken,
      expiresInSeconds: outcome.session.expiresInSeconds,
      refreshToken: outcome.session.refreshToken,
      refreshExpiresAt: outcome.session.refreshExpiresAt,
      user: toPublicUser(outcome.user),
      memberships: outcome.session.memberships,
      activeTenantId: outcome.session.activeTenantId,
      activeRole: outcome.session.activeRole,
      onboarding: outcome.onboarding,
    };
  }

  async logout(rawRefreshToken: string | undefined, auth: AuthenticatedContext | undefined, meta: RequestMetadata): Promise<void> {
    if (auth) {
      await this.repo.revokeSessionById(this.db, auth.sessionId, auth.userId, 'logout');
      await this.repo.writeAuditEvent(this.db, {
        tenantId: auth.activeTenantId,
        actorUserId: auth.userId,
        action: 'auth.logout',
        outcome: 'success',
        targetEntity: 'auth_session',
        targetId: auth.sessionId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    } else if (rawRefreshToken) {
      const revoked = await this.repo.revokeSessionByTokenHash(this.db, hashToken(rawRefreshToken), 'logout');
      if (revoked) {
        await this.repo.writeAuditEvent(this.db, {
          tenantId: revoked.active_tenant_id,
          actorUserId: revoked.user_id,
          action: 'auth.logout',
          outcome: 'success',
          targetEntity: 'auth_session',
          targetId: revoked.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
    }
  }

  async logoutAll(auth: AuthenticatedContext, meta: RequestMetadata): Promise<void> {
    await this.repo.revokeAllSessionsForUser(this.db, auth.userId, 'logout_all');
    await this.repo.writeAuditEvent(this.db, {
      tenantId: auth.activeTenantId,
      actorUserId: auth.userId,
      action: 'auth.logout_all',
      outcome: 'success',
      targetEntity: 'user',
      targetId: auth.userId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  async getMe(auth: AuthenticatedContext) {
    const user = await this.repo.findUserById(this.db, auth.userId);
    if (!user || user.status === 'deactivated') {
      throw new UnauthorizedError('User account is not active', 'UNAUTHORIZED');
    }

    const membershipRows = await this.repo.getUserMemberships(this.db, user.id);
    const memberships = membershipRows.map(toMembershipDto);
    const activeMembership =
      (auth.activeTenantId ? memberships.find((m) => m.tenantId === auth.activeTenantId) : undefined) ??
      memberships[0] ??
      null;
    const onboarding = await this.buildOnboardingStatus(this.db, user, activeMembership?.tenantId ?? null);

    return {
      user: toPublicUser(user),
      memberships,
      activeTenantId: activeMembership?.tenantId ?? null,
      activeRole: activeMembership?.role ?? null,
      onboarding,
    };
  }

  async listSessions(auth: AuthenticatedContext) {
    const sessions = await this.repo.listActiveSessionsForUser(this.db, auth.userId);
    return sessions.map((session) => ({
      id: session.id,
      isCurrent: session.id === auth.sessionId,
      userAgent: session.user_agent,
      ipAddress: session.ip_address,
      expiresAt: toIsoOrNull(session.expires_at),
      lastUsedAt: toIsoOrNull(session.last_used_at),
      createdAt: toIsoOrNull(session.created_at),
    }));
  }

  async revokeSession(auth: AuthenticatedContext, sessionId: string, meta: RequestMetadata): Promise<void> {
    const revoked = await this.repo.revokeSessionById(this.db, sessionId, auth.userId, 'revoked_by_user');
    if (!revoked) {
      throw new NotFoundError('Session not found or already revoked');
    }
    await this.repo.writeAuditEvent(this.db, {
      tenantId: auth.activeTenantId,
      actorUserId: auth.userId,
      action: 'auth.session_revoked',
      outcome: 'success',
      targetEntity: 'auth_session',
      targetId: sessionId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  async verifyEmail(rawToken: string, meta: RequestMetadata): Promise<{ verified: true }> {
    const tokenHash = hashToken(rawToken);

    await this.db.withTransaction(async (client) => {
      const tokenRow = await this.repo.consumeVerificationToken(client, tokenHash, 'email_verify');
      if (!tokenRow) {
        await this.repo.writeAuditEvent(client, {
          action: 'auth.verify_email',
          outcome: 'failure',
          targetEntity: 'verification_token',
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'invalid_or_expired' },
        });
        throw new BadRequestError('Verification link is invalid or has expired', undefined, 'INVALID_TOKEN');
      }

      await this.repo.markEmailVerified(client, tokenRow.user_id);
      await this.repo.writeAuditEvent(client, {
        actorUserId: tokenRow.user_id,
        action: 'auth.verify_email',
        outcome: 'success',
        targetEntity: 'user',
        targetId: tokenRow.user_id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });

    return { verified: true };
  }

  async resendVerification(email: string | undefined, auth: AuthenticatedContext | undefined): Promise<void> {
    let user: UserRow | null = null;
    if (auth) {
      user = await this.repo.findUserById(this.db, auth.userId);
    } else if (email) {
      user = await this.repo.findUserByEmail(this.db, normalizeEmail(email));
    }

    if (!user || !user.email || user.is_email_verified || user.status === 'deactivated') {
      return;
    }

    await this.createAndSendEmailVerification(this.db, user);
  }

  async forgotPassword(email: string, meta: RequestMetadata): Promise<void> {
    const normalized = normalizeEmail(email);
    const user = await this.repo.findUserByEmail(this.db, normalized);

    if (!user || user.status === 'deactivated' || !user.email) {
      await this.repo.writeAuditEvent(this.db, {
        attemptedIdentifier: maskIdentifier(normalized),
        action: 'auth.password_reset_requested',
        outcome: 'failure',
        targetEntity: 'user',
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'not_eligible' },
      });
      return;
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + this.config.auth.passwordResetTtlMinutes * 60 * 1000);

    await this.db.withTransaction(async (client) => {
      await this.repo.invalidateUnusedTokens(client, user.id, 'password_reset');
      await this.repo.createVerificationToken(client, {
        userId: user.id,
        purpose: 'password_reset',
        tokenHash: hashToken(rawToken),
        expiresAt,
      });
      await this.repo.writeAuditEvent(client, {
        actorUserId: user.id,
        attemptedIdentifier: maskIdentifier(normalized),
        action: 'auth.password_reset_requested',
        outcome: 'success',
        targetEntity: 'verification_token',
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });

    const resetUrl = `${this.config.appPublicUrl}/?resetToken=${encodeURIComponent(rawToken)}`;
    await this.notifications.sendPasswordResetEmail({
      email: user.email,
      fullName: user.full_name,
      token: rawToken,
      resetUrl,
      expiresAt,
    });
  }

  async resetPassword(rawToken: string, newPassword: string, meta: RequestMetadata): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const passwordHash = await hashPassword(newPassword);

    await this.db.withTransaction(async (client) => {
      const tokenRow = await this.repo.consumeVerificationToken(client, tokenHash, 'password_reset');
      if (!tokenRow) {
        await this.repo.writeAuditEvent(client, {
          action: 'auth.password_reset',
          outcome: 'failure',
          targetEntity: 'verification_token',
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'invalid_or_expired' },
        });
        throw new BadRequestError('Password reset link is invalid or has expired', undefined, 'INVALID_TOKEN');
      }

      await this.repo.updatePasswordHash(client, tokenRow.user_id, passwordHash);
      await this.repo.revokeAllSessionsForUser(client, tokenRow.user_id, 'password_reset');
      await this.repo.writeAuditEvent(client, {
        actorUserId: tokenRow.user_id,
        action: 'auth.password_reset',
        outcome: 'success',
        targetEntity: 'user',
        targetId: tokenRow.user_id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    });
  }

  async acceptTerms(
    auth: AuthenticatedContext,
    input: { termsVersion?: string; privacyVersion?: string },
    meta: RequestMetadata,
  ) {
    const termsVersion = input.termsVersion ?? this.config.auth.currentTermsVersion;
    const privacyVersion = input.privacyVersion ?? this.config.auth.currentPrivacyVersion;

    const updated = await this.db.withTransaction(async (client) => {
      const user = await this.repo.updateTermsAcceptance(client, auth.userId, termsVersion, privacyVersion);
      await this.repo.writeAuditEvent(client, {
        tenantId: auth.activeTenantId,
        actorUserId: auth.userId,
        action: 'auth.terms_accepted',
        outcome: 'success',
        targetEntity: 'user',
        targetId: auth.userId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { termsVersion, privacyVersion },
      });
      const onboarding = await this.buildOnboardingStatus(client, user, auth.activeTenantId);
      return { user, onboarding };
    });

    return {
      user: toPublicUser(updated.user),
      onboarding: updated.onboarding,
    };
  }

  async getOnboardingStatus(auth: AuthenticatedContext): Promise<OnboardingStatusDto> {
    const user = await this.repo.findUserById(this.db, auth.userId);
    if (!user) {
      throw new UnauthorizedError('User account not found', 'UNAUTHORIZED');
    }
    return this.buildOnboardingStatus(this.db, user, auth.activeTenantId);
  }

  async saveOnboardingFarm(
    auth: AuthenticatedContext,
    input: OnboardingFarmInput,
    meta: RequestMetadata,
  ) {
    const result = await this.db.withTransaction(async (client) => {
      const user = await this.repo.findUserById(client, auth.userId);
      if (!user) {
        throw new UnauthorizedError('User account not found', 'UNAUTHORIZED');
      }

      if (
        user.accepted_terms_version !== this.config.auth.currentTermsVersion ||
        user.privacy_notice_version !== this.config.auth.currentPrivacyVersion ||
        !user.accepted_terms_at
      ) {
        throw new ForbiddenError(
          'Please accept the current Terms of Service and Privacy Notice before creating your farm.',
          'TERMS_ACCEPTANCE_REQUIRED',
        );
      }

      const memberships = await this.repo.getUserMemberships(client, user.id);
      const existingOwnerMembership = memberships.find((m) => m.role === 'Owner');
      let tenantId: string;

      if (existingOwnerMembership) {
        const updated = await this.repo.updateTenantDetails(client, existingOwnerMembership.tenant_id, {
          name: input.farmName,
          location: input.location,
          timezone: input.timezone,
        });
        tenantId = updated.id;
      } else {
        const created = await this.repo.createTenantWithOwner(client, {
          name: input.farmName,
          location: input.location,
          timezone: input.timezone,
          ownerUserId: user.id,
          onboardingStatus: 'pending',
        });
        tenantId = created.id;
      }

      if (input.initialShed) {
        try {
          await this.repo.createShed(client, {
            tenantId,
            name: input.initialShed.name,
            capacity: input.initialShed.capacity,
          });
        } catch (error) {
          if (isPgUniqueViolation(error)) {
            throw new ConflictError('A shed with that name already exists on this farm', 'SHED_NAME_EXISTS', {
              fields: { 'initialShed.name': 'Shed name must be unique within the farm' },
            });
          }
          throw error;
        }
      }

      const sheds = await this.repo.listShedsForTenant(client, tenantId);
      if (sheds.length > 0) {
        await this.repo.markTenantOnboardingCompleted(client, tenantId);
      }

      await this.repo.updateSessionActiveTenant(client, auth.sessionId, tenantId);
      await this.repo.writeAuditEvent(client, {
        tenantId,
        actorUserId: user.id,
        action: existingOwnerMembership ? 'onboarding.farm_updated' : 'onboarding.farm_created',
        outcome: 'success',
        targetEntity: 'tenant',
        targetId: tenantId,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { shedCount: sheds.length },
      });

      const { token: accessToken, expiresInSeconds } = await signAccessToken(this.config.auth, {
        userId: user.id,
        sessionId: auth.sessionId,
        activeTenantId: tenantId,
        activeRole: 'Owner',
      });

      const updatedMemberships = (await this.repo.getUserMemberships(client, user.id)).map(toMembershipDto);
      const onboarding = await this.buildOnboardingStatus(client, user, tenantId);

      return {
        accessToken,
        expiresInSeconds,
        activeTenantId: tenantId,
        activeRole: 'Owner' as RoleType,
        memberships: updatedMemberships,
        onboarding,
      };
    });

    return result;
  }

  async addOnboardingShed(
    auth: AuthenticatedContext,
    input: OnboardingShedInput,
    meta: RequestMetadata,
  ) {
    if (!auth.activeTenantId || auth.activeRole !== 'Owner') {
      throw new ForbiddenError('Only a farm Owner can add sheds during onboarding', 'FORBIDDEN');
    }

    try {
      return await this.db.withTransaction(async (client) => {
        const user = await this.repo.findUserById(client, auth.userId);
        if (!user) {
          throw new UnauthorizedError('User account not found', 'UNAUTHORIZED');
        }

        const shed = await this.repo.createShed(client, {
          tenantId: auth.activeTenantId!,
          name: input.name,
          capacity: input.capacity,
        });

        await this.repo.markTenantOnboardingCompleted(client, auth.activeTenantId!);
        await this.repo.writeAuditEvent(client, {
          tenantId: auth.activeTenantId,
          actorUserId: auth.userId,
          action: 'onboarding.shed_created',
          outcome: 'success',
          targetEntity: 'shed',
          targetId: shed.id,
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { capacity: shed.capacity },
        });

        const memberships = (await this.repo.getUserMemberships(client, auth.userId)).map(toMembershipDto);
        const onboarding = await this.buildOnboardingStatus(client, user, auth.activeTenantId);
        return { shed, memberships, onboarding };
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError('A shed with that name already exists on this farm', 'SHED_NAME_EXISTS', {
          fields: { name: 'Shed name must be unique within the farm' },
        });
      }
      throw error;
    }
  }

  async createInvitation(
    auth: AuthenticatedContext,
    input: CreateInvitationInput,
    meta: RequestMetadata,
  ) {
    if (!auth.activeTenantId || auth.activeRole !== 'Owner') {
      throw new ForbiddenError('Only the farm Owner can invite team members', 'FORBIDDEN');
    }

    const tenant = await this.repo.findTenantById(this.db, auth.activeTenantId);
    if (!tenant) {
      throw new NotFoundError('Farm workspace not found');
    }

    const advisorExpiresAt = input.advisorExpiresAt ? new Date(input.advisorExpiresAt) : null;
    if (advisorExpiresAt && advisorExpiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Advisor access expiry must be in the future', {
        fields: { advisorExpiresAt: 'Choose a future date and time' },
      });
    }

    const normalizedEmail = normalizeEmail(input.email);
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + this.config.auth.invitationTtlHours * 60 * 60 * 1000);

    const invitation = await this.db.withTransaction(async (client) => {
      const created = await this.repo.createInvitation(client, {
        tenantId: tenant.id,
        invitedBy: auth.userId,
        email: normalizedEmail,
        role: input.role,
        tokenHash: hashToken(rawToken),
        advisorExpiresAt,
        expiresAt,
      });

      await this.repo.writeAuditEvent(client, {
        tenantId: tenant.id,
        actorUserId: auth.userId,
        attemptedIdentifier: maskIdentifier(normalizedEmail),
        action: 'auth.invitation_created',
        outcome: 'success',
        targetEntity: 'staff_invitation',
        targetId: created.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { role: input.role, advisorExpiresAt: advisorExpiresAt?.toISOString() ?? null },
      });

      return created;
    });

    const inviteUrl = `${this.config.appPublicUrl}/?inviteToken=${encodeURIComponent(rawToken)}`;
    await this.notifications.sendStaffInvitationEmail({
      email: normalizedEmail,
      farmName: tenant.name,
      role: input.role,
      token: rawToken,
      inviteUrl,
      expiresAt,
    });

    return {
      invitation: this.toInvitationDto(invitation),
      ...(this.config.isProduction ? {} : { inviteToken: rawToken, inviteUrl }),
    };
  }

  private toInvitationDto(row: StaffInvitationRow) {
    let status: 'pending' | 'accepted' | 'revoked' | 'expired' = 'pending';
    if (row.accepted_at) {
      status = 'accepted';
    } else if (row.revoked_at) {
      status = 'revoked';
    } else if (new Date(row.expires_at).getTime() <= Date.now()) {
      status = 'expired';
    }

    return {
      id: row.id,
      email: row.email,
      role: row.role,
      status,
      advisorExpiresAt: toIsoOrNull(row.advisor_expires_at),
      expiresAt: toIsoOrNull(row.expires_at),
      acceptedAt: toIsoOrNull(row.accepted_at),
      revokedAt: toIsoOrNull(row.revoked_at),
      createdAt: toIsoOrNull(row.created_at),
    };
  }

  async listInvitations(auth: AuthenticatedContext) {
    if (!auth.activeTenantId || auth.activeRole !== 'Owner') {
      throw new ForbiddenError('Only the farm Owner can view invitations', 'FORBIDDEN');
    }
    const rows = await this.repo.listInvitationsForTenant(this.db, auth.activeTenantId);
    return rows.map((row) => this.toInvitationDto(row));
  }

  async revokeInvitation(auth: AuthenticatedContext, invitationId: string, meta: RequestMetadata): Promise<void> {
    if (!auth.activeTenantId || auth.activeRole !== 'Owner') {
      throw new ForbiddenError('Only the farm Owner can revoke invitations', 'FORBIDDEN');
    }

    const revoked = await this.repo.revokeInvitation(this.db, invitationId, auth.activeTenantId);
    if (!revoked) {
      throw new NotFoundError('Pending invitation not found');
    }

    await this.repo.writeAuditEvent(this.db, {
      tenantId: auth.activeTenantId,
      actorUserId: auth.userId,
      action: 'auth.invitation_revoked',
      outcome: 'success',
      targetEntity: 'staff_invitation',
      targetId: invitationId,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  async previewInvitation(rawToken: string) {
    const invitation = await this.repo.findInvitationByTokenHash(this.db, hashToken(rawToken));
    if (!invitation) {
      throw new NotFoundError('Invitation not found', 'INVITATION_NOT_FOUND');
    }
    if (invitation.revoked_at) {
      throw new GoneError('This invitation has been revoked', 'INVITATION_REVOKED');
    }
    if (invitation.accepted_at) {
      throw new GoneError('This invitation has already been used', 'INVITATION_USED');
    }
    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      throw new GoneError('This invitation has expired', 'INVITATION_EXPIRED');
    }

    return {
      email: invitation.email,
      farmName: invitation.tenant_name ?? 'Farm Workspace',
      role: invitation.role,
      expiresAt: toIsoOrNull(invitation.expires_at),
      advisorExpiresAt: toIsoOrNull(invitation.advisor_expires_at),
    };
  }

  async acceptInvitation(
    input: AcceptInvitationInput,
    auth: AuthenticatedContext | undefined,
    meta: RequestMetadata,
  ): Promise<AuthSessionResult> {
    const tokenHash = hashToken(input.token);

    // Pre-hash password outside the DB transaction if provided
    const preHashedPassword = input.password ? await hashPassword(input.password) : null;

    const result = await this.db.withTransaction(async (client) => {
      const invitation = await this.repo.findInvitationByTokenHash(client, tokenHash);
      if (!invitation) {
        throw new NotFoundError('Invitation not found', 'INVITATION_NOT_FOUND');
      }
      if (invitation.revoked_at) {
        throw new GoneError('This invitation has been revoked', 'INVITATION_REVOKED');
      }
      if (invitation.accepted_at) {
        throw new GoneError('This invitation has already been used', 'INVITATION_USED');
      }
      if (new Date(invitation.expires_at).getTime() <= Date.now()) {
        throw new GoneError('This invitation has expired', 'INVITATION_EXPIRED');
      }

      let user: UserRow;
      if (auth) {
        const existingUser = await this.repo.findUserById(client, auth.userId);
        if (!existingUser) {
          throw new UnauthorizedError('Authenticated user not found', 'UNAUTHORIZED');
        }
        if (!existingUser.email || normalizeEmail(existingUser.email) !== normalizeEmail(invitation.email)) {
          throw new ForbiddenError(
            'Please sign in with the email address that received this invitation.',
            'INVITATION_EMAIL_MISMATCH',
          );
        }
        user = existingUser;
      } else {
        const existingByEmail = await this.repo.findUserByEmail(client, invitation.email);
        if (existingByEmail) {
          throw new ConflictError(
            'An account already exists for this email. Please sign in first to accept the invitation.',
            'SIGN_IN_REQUIRED',
          );
        }
        if (!input.fullName || !preHashedPassword || input.acceptTerms !== true) {
          throw new BadRequestError(
            'Full name, password, and terms acceptance are required to create your account',
            {
              fields: {
                ...(!input.fullName ? { fullName: 'Full name is required' } : {}),
                ...(!preHashedPassword ? { password: 'Password is required' } : {}),
                ...(input.acceptTerms !== true ? { acceptTerms: 'You must accept the terms to continue' } : {}),
              },
            },
            'VALIDATION_ERROR',
          );
        }

        const now = new Date();
        user = await this.repo.createUser(client, {
          email: normalizeEmail(invitation.email),
          phone: input.phone ? normalizePhone(input.phone) : null,
          fullName: input.fullName,
          passwordHash: preHashedPassword,
          preferredLanguage: input.preferredLanguage,
          acceptedTermsVersion: this.config.auth.currentTermsVersion,
          acceptedTermsAt: now,
          privacyNoticeVersion: this.config.auth.currentPrivacyVersion,
          privacyAcceptedAt: now,
          isEmailVerified: true, // Email ownership proven via invitation token
        });
      }

      const consumed = await this.repo.consumeInvitation(client, invitation.id, user.id);
      if (!consumed) {
        throw new GoneError('This invitation is no longer valid', 'INVITATION_USED');
      }

      const advisorExpiresAt = invitation.advisor_expires_at ? new Date(invitation.advisor_expires_at) : null;
      await this.repo.upsertMembership(client, {
        tenantId: invitation.tenant_id,
        userId: user.id,
        role: invitation.role,
        advisorExpiresAt,
      });

      const session = await this.issueSession(client, user, meta, {
        preferredTenantId: invitation.tenant_id,
      });
      const onboarding = await this.buildOnboardingStatus(client, user, invitation.tenant_id);

      await this.repo.writeAuditEvent(client, {
        tenantId: invitation.tenant_id,
        actorUserId: user.id,
        attemptedIdentifier: maskIdentifier(invitation.email),
        action: 'auth.invitation_accepted',
        outcome: 'success',
        targetEntity: 'staff_invitation',
        targetId: invitation.id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { role: invitation.role },
      });

      return { user, session, onboarding };
    });

    return {
      accessToken: result.session.accessToken,
      expiresInSeconds: result.session.expiresInSeconds,
      refreshToken: result.session.refreshToken,
      refreshExpiresAt: result.session.refreshExpiresAt,
      user: toPublicUser(result.user),
      memberships: result.session.memberships,
      activeTenantId: result.session.activeTenantId,
      activeRole: result.session.activeRole,
      onboarding: result.onboarding,
    };
  }
}
