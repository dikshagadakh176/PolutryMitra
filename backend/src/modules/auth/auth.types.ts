export type RoleType = 'Owner' | 'Manager' | 'Worker' | 'Advisor';
export type UserStatus = 'invited' | 'active' | 'deactivated';
export type MembershipStatus = 'active' | 'revoked';
export type TenantOnboardingStatus = 'pending' | 'completed';
export type PreferredLanguage = 'en' | 'mr';

export interface UserRow {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string;
  password_hash: string;
  is_email_verified: boolean;
  is_phone_verified: boolean;
  status: UserStatus;
  accepted_terms_version: string | null;
  accepted_terms_at: Date | string | null;
  privacy_notice_version: string | null;
  privacy_accepted_at: Date | string | null;
  preferred_language: PreferredLanguage;
  failed_login_attempts: number;
  locked_until: Date | string | null;
  last_login_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface TenantRow {
  id: string;
  name: string;
  location: string;
  timezone: string;
  onboarding_status: TenantOnboardingStatus;
  status: 'active' | 'suspended' | 'closed';
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface MembershipSummaryRow {
  membership_id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_location: string;
  tenant_timezone: string;
  onboarding_status: TenantOnboardingStatus;
  tenant_status: 'active' | 'suspended' | 'closed';
  role: RoleType;
  membership_status: MembershipStatus;
  advisor_expires_at: Date | string | null;
  shed_count: string | number;
}

export interface ShedRow {
  id: string;
  tenant_id: string;
  name: string;
  capacity: number;
  status: 'active' | 'inactive';
  created_at: Date | string;
}

export interface AuthSessionRow {
  id: string;
  user_id: string;
  active_tenant_id: string | null;
  family_id: string;
  token_hash: string;
  user_agent: string | null;
  ip_address: string | null;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  revoked_reason: string | null;
  replaced_by_session_id: string | null;
  last_used_at: Date | string | null;
  created_at: Date | string;
}

export interface VerificationTokenRow {
  id: string;
  user_id: string;
  purpose: 'email_verify' | 'password_reset';
  token_hash: string;
  expires_at: Date | string;
  used_at: Date | string | null;
  created_at: Date | string;
}

export interface StaffInvitationRow {
  id: string;
  tenant_id: string;
  invited_by: string;
  email: string;
  role: Exclude<RoleType, 'Owner'>;
  token_hash: string;
  advisor_expires_at: Date | string | null;
  expires_at: Date | string;
  accepted_at: Date | string | null;
  accepted_by: string | null;
  revoked_at: Date | string | null;
  created_at: Date | string;
  tenant_name?: string;
}

export interface PublicUserDto {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  status: UserStatus;
  preferredLanguage: PreferredLanguage;
  acceptedTermsVersion: string | null;
  acceptedTermsAt: string | null;
  privacyNoticeVersion: string | null;
  privacyAcceptedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface MembershipDto {
  membershipId: string;
  tenantId: string;
  farmName: string;
  location: string;
  timezone: string;
  onboardingStatus: TenantOnboardingStatus;
  tenantStatus: 'active' | 'suspended' | 'closed';
  role: RoleType;
  advisorExpiresAt: string | null;
  shedCount: number;
}

export interface RequestMetadata {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthenticatedContext {
  userId: string;
  sessionId: string;
  activeTenantId: string | null;
  activeRole: RoleType | null;
}

export interface OnboardingStatusDto {
  needsTerms: boolean;
  needsFarm: boolean;
  needsShed: boolean;
  completed: boolean;
  currentTermsVersion: string;
  currentPrivacyVersion: string;
  tenant: {
    id: string;
    name: string;
    location: string;
    timezone: string;
    onboardingStatus: TenantOnboardingStatus;
  } | null;
  sheds: Array<{
    id: string;
    name: string;
    capacity: number;
    status: 'active' | 'inactive';
  }>;
}
