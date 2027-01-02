import type { MembershipStatus, RoleType, TenantOnboardingStatus } from '../auth/auth.types.js';

export interface FarmProfileRow {
  id: string;
  farm_code: string;
  name: string;
  location: string;
  timezone: string;
  total_capacity_label: string | null;
  market_rate_per_kg: string | number | null;
  onboarding_status: TenantOnboardingStatus;
  status: 'active' | 'suspended' | 'closed';
  shed_count: string | number;
  active_shed_count: string | number;
  total_shed_capacity: string | number | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface FarmProfileDto {
  id: string;
  farmCode: string;
  name: string;
  location: string;
  timezone: string;
  totalCapacityLabel: string | null;
  marketRatePerKg: number | null;
  onboardingStatus: TenantOnboardingStatus;
  status: 'active' | 'suspended' | 'closed';
  shedCount: number;
  activeShedCount: number;
  totalShedCapacity: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantMemberRow {
  membership_id: string;
  tenant_id: string;
  user_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: RoleType;
  status: MembershipStatus;
  assigned_scope: string;
  advisor_expires_at: Date | string | null;
  user_status: 'invited' | 'active' | 'deactivated';
  created_at: Date | string;
  updated_at: Date | string;
}

export interface TenantMemberDto {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: RoleType;
  status: MembershipStatus;
  effectiveStatus: 'active' | 'revoked' | 'expired';
  assignedScope: string;
  advisorExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShedDetailRow {
  id: string;
  tenant_id: string;
  name: string;
  capacity: number;
  status: 'active' | 'inactive';
  ventilation_mode: string;
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ShedDto {
  id: string;
  tenantId: string;
  name: string;
  capacity: number;
  status: 'active' | 'inactive';
  ventilationMode: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEventQueryRow {
  id: string;
  tenant_id: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  attempted_identifier: string | null;
  action: string;
  outcome: 'success' | 'failure' | 'denied';
  target_entity: string;
  target_id: string | null;
  request_id: string | null;
  metadata: Record<string, unknown>;
  created_at: Date | string;
}

export interface AuditEventDto {
  id: string;
  action: string;
  outcome: 'success' | 'failure' | 'denied';
  targetEntity: string;
  targetId: string | null;
  actorName: string | null;
  actorIdentifier: string | null;
  requestId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
