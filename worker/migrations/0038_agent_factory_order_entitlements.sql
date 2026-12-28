-- Payment events and one-time entitlements are persisted independently of any provider integration.
CREATE TABLE IF NOT EXISTS af_order_payment_events (
  id TEXT PRIMARY KEY,
  payment_provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES af_orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK(event_type IN ('payment_succeeded')),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64),
  status TEXT NOT NULL CHECK(status IN ('received','processed','rejected')),
  received_at TEXT NOT NULL,
  processed_at TEXT,
  UNIQUE(payment_provider,provider_event_id)
);
CREATE INDEX IF NOT EXISTS idx_af_order_payment_events_order
  ON af_order_payment_events(order_id,received_at DESC);

CREATE TABLE IF NOT EXISTS af_order_entitlements (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES af_orders(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL REFERENCES af_agents(id),
  agent_version_id TEXT NOT NULL REFERENCES af_agent_versions(id),
  status TEXT NOT NULL CHECK(status IN ('active','revoked')),
  billing_type TEXT NOT NULL CHECK(billing_type='one_time'),
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_af_order_entitlements_agent_version
  ON af_order_entitlements(agent_id,agent_version_id,status);

CREATE TABLE IF NOT EXISTS af_order_entitlement_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES af_orders(id) ON DELETE CASCADE,
  entitlement_id TEXT NOT NULL REFERENCES af_order_entitlements(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK(event_type IN ('granted','revoked')),
  actor TEXT NOT NULL CHECK(actor IN ('verified_payment_provider','authorized_owner')),
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_af_order_entitlement_events_order
  ON af_order_entitlement_events(order_id,created_at);
CREATE TRIGGER IF NOT EXISTS af_order_entitlement_events_no_update
BEFORE UPDATE ON af_order_entitlement_events
BEGIN
  SELECT RAISE(ABORT,'order entitlement events are immutable');
END;
CREATE TRIGGER IF NOT EXISTS af_order_entitlement_events_no_delete
BEFORE DELETE ON af_order_entitlement_events
BEGIN
  SELECT RAISE(ABORT,'order entitlement events are immutable');
END;

CREATE UNIQUE INDEX IF NOT EXISTS idx_af_orders_provider_reference_unique
  ON af_orders(LOWER(payment_provider),provider_reference)
  WHERE provider_reference IS NOT NULL AND payment_provider <> 'not_selected';
