-- Module 4 (Final Module): Daily Operations, Corrections, Weight Samples, Health Events,
-- Vaccinations, Explainable Rule Alerts, Batch Finance, Bio-Security Logs & Inventory.
-- All tables are tenant-scoped with fail-closed PostgreSQL Row-Level Security (RLS).

CREATE TABLE IF NOT EXISTS daily_operational_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  feed_kg NUMERIC(10, 2) NOT NULL CHECK (feed_kg >= 0),
  water_liters NUMERIC(10, 2) CHECK (water_liters IS NULL OR water_liters >= 0),
  mortality_count INTEGER NOT NULL DEFAULT 0 CHECK (mortality_count >= 0),
  cull_count INTEGER NOT NULL DEFAULT 0 CHECK (cull_count >= 0),
  notes TEXT,
  idempotency_key TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, batch_id, log_date),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_daily_logs_tenant_batch_date
  ON daily_operational_logs (tenant_id, batch_id, log_date DESC);

CREATE TABLE IF NOT EXISTS operational_record_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  daily_log_id UUID NOT NULL REFERENCES daily_operational_logs(id) ON DELETE CASCADE,
  old_values JSONB NOT NULL,
  new_values JSONB NOT NULL,
  reason TEXT NOT NULL,
  corrected_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_corrections_tenant_log
  ON operational_record_corrections (tenant_id, daily_log_id, created_at DESC);

CREATE TABLE IF NOT EXISTS weight_samples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  sample_date DATE NOT NULL,
  sample_size INTEGER NOT NULL CHECK (sample_size > 0),
  avg_weight_grams NUMERIC(10, 2) NOT NULL CHECK (avg_weight_grams > 0),
  method TEXT NOT NULL DEFAULT 'Manual Sample Scale',
  is_outlier BOOLEAN NOT NULL DEFAULT FALSE,
  outlier_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  recorded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_weight_samples_tenant_batch_date
  ON weight_samples (tenant_id, batch_id, sample_date DESC);

CREATE TABLE IF NOT EXISTS health_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('Mortality', 'Behavior', 'Environment', 'Bio-Security')),
  severity TEXT NOT NULL CHECK (severity IN ('high', 'medium', 'low')),
  summary TEXT NOT NULL,
  details TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_events_tenant_batch
  ON health_events (tenant_id, batch_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS vaccination_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  scheduled_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Completed', 'Upcoming', 'In Progress')),
  responsible_person TEXT NOT NULL,
  notes TEXT,
  recorded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vaccination_logs_tenant_batch
  ON vaccination_logs (tenant_id, batch_id, scheduled_date DESC);

CREATE TABLE IF NOT EXISTS rule_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  rule_key TEXT NOT NULL,
  rule_version TEXT NOT NULL DEFAULT 'v1.0',
  dedup_key TEXT NOT NULL,
  title TEXT NOT NULL,
  title_mr TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('high', 'medium', 'low')),
  observed_value TEXT NOT NULL,
  threshold_rule TEXT NOT NULL,
  comparison_period TEXT NOT NULL,
  data_confidence TEXT NOT NULL CHECK (data_confidence IN ('verified', 'low_confidence')),
  missing_data_reason TEXT,
  advisory_next_step TEXT NOT NULL,
  advisory_next_step_mr TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'actioned', 'dismissed')),
  actioned_by UUID REFERENCES users(id),
  actioned_at TIMESTAMPTZ,
  action_note TEXT,
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rule_alerts_active_dedup
  ON rule_alerts (tenant_id, dedup_key)
  WHERE status IN ('open', 'acknowledged');

CREATE INDEX IF NOT EXISTS idx_rule_alerts_tenant_status
  ON rule_alerts (tenant_id, status, triggered_at DESC);

CREATE TABLE IF NOT EXISTS batch_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('Chick Placement', 'Feed', 'Medicine & Vaccines', 'Utilities', 'Other')),
  description TEXT NOT NULL,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  expense_date DATE NOT NULL,
  allocation_note TEXT,
  is_post_close_adjustment BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_batch_expenses_tenant_batch
  ON batch_expenses (tenant_id, batch_id, expense_date DESC);

CREATE TABLE IF NOT EXISTS batch_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  buyer_name TEXT NOT NULL,
  quantity_birds INTEGER NOT NULL CHECK (quantity_birds > 0),
  total_weight_kg NUMERIC(10, 2) NOT NULL CHECK (total_weight_kg > 0),
  unit_price_inr NUMERIC(10, 2) NOT NULL CHECK (unit_price_inr > 0),
  total_amount_inr NUMERIC(12, 2) NOT NULL CHECK (total_amount_inr > 0),
  sale_date DATE NOT NULL,
  is_partial BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_batch_sales_tenant_batch
  ON batch_sales (tenant_id, batch_id, sale_date DESC);

-- Bio-security sanitation checklists & visitor logs
CREATE TABLE IF NOT EXISTS sanitation_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  schedule_note TEXT,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS visitor_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role_or_company TEXT NOT NULL,
  vehicle_number TEXT,
  sanitized BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'On Site' CHECK (status IN ('On Site', 'Departed')),
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_out_at TIMESTAMPTZ,
  recorded_by UUID NOT NULL REFERENCES users(id)
);

-- Inventory items & purchase orders
CREATE TABLE IF NOT EXISTS inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('feed', 'medical', 'disinfectant')),
  name TEXT NOT NULL,
  category_label TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity >= 0),
  max_capacity NUMERIC(12, 2) CHECK (max_capacity IS NULL OR max_capacity > 0),
  reorder_threshold NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reorder_threshold >= 0),
  storage_note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  inventory_item_id UUID REFERENCES inventory_items(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL,
  item_summary TEXT NOT NULL,
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Ordered' CHECK (status IN ('Ordered', 'In Transit', 'Delivered')),
  ordered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id)
);

-- Enable fail-closed PostgreSQL Row-Level Security on every tenant-scoped table
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'daily_operational_logs',
    'operational_record_corrections',
    'weight_samples',
    'health_events',
    'vaccination_logs',
    'rule_alerts',
    'batch_expenses',
    'batch_sales',
    'sanitation_tasks',
    'visitor_logs',
    'inventory_items',
    'purchase_orders'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_tenant_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      tbl || '_tenant_isolation',
      tbl
    );
  END LOOP;
END $$;
