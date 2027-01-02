import type { Language, RoleType } from './poultry';

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  status: 'invited' | 'active' | 'deactivated';
  preferredLanguage: Language;
  acceptedTermsVersion: string | null;
  acceptedTermsAt: string | null;
  privacyNoticeVersion: string | null;
  privacyAcceptedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthMembership {
  membershipId: string;
  tenantId: string;
  farmName: string;
  location: string;
  timezone: string;
  onboardingStatus: 'pending' | 'completed';
  tenantStatus: 'active' | 'suspended' | 'closed';
  role: RoleType;
  advisorExpiresAt: string | null;
  shedCount: number;
}

export interface OnboardingShed {
  id: string;
  name: string;
  capacity: number;
  status: 'active' | 'inactive';
}

export interface OnboardingStatus {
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
    onboardingStatus: 'pending' | 'completed';
  } | null;
  sheds: OnboardingShed[];
}

export interface AuthSessionPayload {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUser;
  memberships: AuthMembership[];
  activeTenantId: string | null;
  activeRole: RoleType | null;
  onboarding: OnboardingStatus;
}

export interface AuthSessionSummary {
  id: string;
  isCurrent: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string | null;
}

export interface StaffInvitationSummary {
  id: string;
  email: string;
  role: Exclude<RoleType, 'Owner'>;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  advisorExpiresAt: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string | null;
}

export interface InvitationPreview {
  email: string;
  farmName: string;
  role: Exclude<RoleType, 'Owner'>;
  expiresAt: string | null;
  advisorExpiresAt: string | null;
}
