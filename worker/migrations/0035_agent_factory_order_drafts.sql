-- Extend the existing order table for immutable, pre-payment order drafts.
-- Legacy rows remain valid; new draft rows use payment_provider='not_selected'.
ALTER TABLE af_orders ADD COLUMN agent_id TEXT REFERENCES af_agents(id);
ALTER TABLE af_orders ADD COLUMN agent_version_id TEXT REFERENCES af_agent_versions(id);
ALTER TABLE af_orders ADD COLUMN buyer_scope_hash TEXT;
ALTER TABLE af_orders ADD COLUMN idempotency_key TEXT;
ALTER TABLE af_orders ADD COLUMN request_fingerprint TEXT;
ALTER TABLE af_orders ADD COLUMN product_title TEXT;
ALTER TABLE af_orders ADD COLUMN product_snapshot_json TEXT;
ALTER TABLE af_orders ADD COLUMN commercial_terms_json TEXT;
ALTER TABLE af_orders ADD COLUMN order_snapshot_json TEXT;
ALTER TABLE af_orders ADD COLUMN updated_at TEXT;
ALTER TABLE af_orders ADD COLUMN expires_at TEXT;
ALTER TABLE af_orders ADD COLUMN paid_at TEXT;
ALTER TABLE af_orders ADD COLUMN cancelled_at TEXT;
ALTER TABLE af_orders ADD COLUMN refunded_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_af_orders_buyer_idempotency
  ON af_orders(buyer_scope_hash,idempotency_key)
  WHERE buyer_scope_hash IS NOT NULL AND idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_af_orders_agent_version
  ON af_orders(agent_id,agent_version_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_af_orders_expiry
  ON af_orders(status,expires_at);
