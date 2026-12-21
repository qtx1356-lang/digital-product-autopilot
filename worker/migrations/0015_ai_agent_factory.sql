-- AI Agent Factory: isolated tables; does not alter existing ProductPilot or FreelancePilot records.
CREATE TABLE IF NOT EXISTS af_opportunities (
  id TEXT PRIMARY KEY,
  problem TEXT NOT NULL,
  audience TEXT NOT NULL,
  evidence_url TEXT,
  evidence_summary TEXT,
  demand_score INTEGER NOT NULL DEFAULT 0 CHECK (demand_score BETWEEN 0 AND 100),
  competition_score INTEGER NOT NULL DEFAULT 0 CHECK (competition_score BETWEEN 0 AND 100),
  willingness_to_pay_score INTEGER NOT NULL DEFAULT 0 CHECK (willingness_to_pay_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS af_agents (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT REFERENCES af_opportunities(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  target_customer TEXT NOT NULL,
  one_time_price_minor INTEGER NOT NULL DEFAULT 0,
  monthly_price_minor INTEGER NOT NULL DEFAULT 0,
  workflow_json TEXT NOT NULL DEFAULT '{}',
  tools_json TEXT NOT NULL DEFAULT '[]',
  safety_json TEXT NOT NULL DEFAULT '{}',
  version TEXT NOT NULL DEFAULT '0.1.0',
  status TEXT NOT NULL DEFAULT 'specification',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS af_build_runs (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES af_agents(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  error_text TEXT,
  started_at TEXT,
  finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS af_test_results (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES af_agents(id) ON DELETE CASCADE,
  build_run_id TEXT REFERENCES af_build_runs(id) ON DELETE SET NULL,
  suite TEXT NOT NULL,
  passed INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  report_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS af_listings (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES af_agents(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  one_time_price_minor INTEGER,
  monthly_price_minor INTEGER,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'draft',
  approved_at TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS af_promotion_drafts (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES af_listings(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  destination_url TEXT,
  content TEXT NOT NULL,
  compliance_status TEXT NOT NULL DEFAULT 'pending_review',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  published_url TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS af_orders (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES af_listings(id),
  customer_email TEXT NOT NULL,
  payment_provider TEXT NOT NULL,
  provider_reference TEXT UNIQUE,
  billing_type TEXT NOT NULL CHECK (billing_type IN ('one_time','subscription')),
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_af_opportunities_status ON af_opportunities(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_agents_status ON af_agents(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_runs_queue ON af_build_runs(status, created_at);
CREATE INDEX IF NOT EXISTS idx_af_promotions_review ON af_promotion_drafts(approval_status, compliance_status);
CREATE INDEX IF NOT EXISTS idx_af_orders_status ON af_orders(status, created_at DESC);
