-- Module 2: Tenant Farm Profile, RBAC Membership Scope, Shed Metadata & PostgreSQL RLS
-- Additive and fully compatible with Module 1 (0001_auth_and_onboarding.sql).

-- Farm profile extensions (FR-FARM-01)
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS farm_code TEXT DEFAULT ('PM-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 8))),
  ADD COLUMN IF NOT EXISTS total_capacity_label TEXT,
  ADD COLUMN IF NOT EXISTS market_rate_per_kg NUMERIC(10, 2);

-- Backfill deterministic human-readable farm code for any existing tenants
UPDATE tenants
SET farm_code = 'PM-' || UPPER(SUBSTRING(REPLACE(id::text, '-', ''), 1, 8))
WHERE farm_code IS NULL;

ALTER TABLE tenants
  ALTER COLUMN farm_code SET DEFAULT ('PM-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 8))),
  ALTER COLUMN farm_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_farm_code_unique ON tenants (farm_code);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tenants_market_rate_positive'
  ) THEN
    ALTER TABLE tenants
      ADD CONSTRAINT tenants_market_rate_positive
      CHECK (market_rate_per_kg IS NULL OR market_rate_per_kg > 0);
  END IF;
END $$;

-- RBAC membership scope metadata (FR-RBAC-01..04)
ALTER TABLE tenant_memberships
  ADD COLUMN IF NOT EXISTS assigned_scope TEXT NOT NULL DEFAULT 'All assigned farm operations';

-- Shed operational metadata extensions (FR-FARM-02)
ALTER TABLE sheds
  ADD COLUMN IF NOT EXISTS ventilation_mode TEXT NOT NULL DEFAULT 'Manual Baseline',
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Additional indexes for tenant-scoped queries and audit filtering
CREATE INDEX IF NOT EXISTS idx_sheds_tenant_status ON sheds (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_created_at ON audit_events (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_action ON audit_events (action);

-- PostgreSQL Row-Level Security (RLS) on tenant-scoped tables.
-- Fail-closed: NULLIF(..., '')::uuid evaluates to NULL when app.tenant_id is unset,
-- denying cross-tenant reads/writes for any non-owner runtime DB role without BYPASSRLS.
ALTER TABLE sheds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sheds_tenant_isolation ON sheds;
CREATE POLICY sheds_tenant_isolation ON sheds
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE staff_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_invitations_tenant_isolation ON staff_invitations;
CREATE POLICY staff_invitations_tenant_isolation ON staff_invitations
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_events_tenant_isolation ON audit_events;
CREATE POLICY audit_events_tenant_isolation ON audit_events
  USING (
    tenant_id IS NULL
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id IS NULL
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );
