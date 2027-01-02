import type { RoleType } from './poultry';

export type Permission =
  | 'farm:read'
  | 'farm:update'
  | 'shed:read'
  | 'shed:write'
  | 'shed:delete'
  | 'batch:read'
  | 'batch:write'
  | 'batch:transition'
  | 'batch:archive'
  | 'team:read'
  | 'team:manage'
  | 'advisor:revoke'
  | 'audit:read'
  | 'finance:read'
  | 'finance:write'
  | 'daily_log:write'
  | 'daily_log:correct'
  | 'alert:action'
  | 'report:export';

export interface FarmProfileDto {
  id: string;
  farmCode: string;
  name: string;
  location: string;
  timezone: string;
  totalCapacityLabel: string | null;
  marketRatePerKg: number | null;
  onboardingStatus: 'pending' | 'completed';
  status: 'active' | 'suspended' | 'closed';
  shedCount: number;
  activeShedCount: number;
  totalShedCapacity: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantMemberDto {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: RoleType;
  status: 'active' | 'revoked';
  effectiveStatus: 'active' | 'revoked' | 'expired';
  assignedScope: string;
  advisorExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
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
