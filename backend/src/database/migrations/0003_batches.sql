-- Module 3: Batch Lifecycle Management (FR-BATCH-01 to FR-BATCH-05)
-- Tenant-scoped with fail-closed PostgreSQL Row-Level Security and idempotency support.

CREATE TABLE IF NOT EXISTS batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  shed_id UUID NOT NULL REFERENCES sheds(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  bird_type TEXT NOT NULL CHECK (bird_type IN ('Broiler', 'Layer')),
  breed TEXT NOT NULL,
  placement_date DATE NOT NULL,
  target_harvest_day INTEGER NOT NULL DEFAULT 42 CHECK (target_harvest_day >= 1 AND target_harvest_day <= 1000),
  opening_count INTEGER NOT NULL CHECK (opening_count > 0),
  closing_count INTEGER CHECK (closing_count IS NULL OR closing_count >= 0),
  closing_exception_note TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'completed', 'archived')),
  notes TEXT,
  idempotency_key TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  completed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_batches_tenant_status ON batches (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_batches_tenant_shed ON batches (tenant_id, shed_id);
CREATE INDEX IF NOT EXISTS idx_batches_tenant_placement ON batches (tenant_id, placement_date DESC);

-- Fail-closed PostgreSQL Row-Level Security
ALTER TABLE batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS batches_tenant_isolation ON batches;
CREATE POLICY batches_tenant_isolation ON batches
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
