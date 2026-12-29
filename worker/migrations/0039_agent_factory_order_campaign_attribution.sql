-- Preserve the originating published promotion campaign on a buyer's order draft.
-- The campaign is validated against the listing and published queue record before storage.
ALTER TABLE af_orders ADD COLUMN promotion_queue_id TEXT REFERENCES af_promotion_queue(id) ON DELETE SET NULL;
ALTER TABLE af_orders ADD COLUMN attribution_source TEXT;
ALTER TABLE af_orders ADD COLUMN attribution_medium TEXT;
ALTER TABLE af_orders ADD COLUMN attribution_captured_at TEXT;

CREATE INDEX IF NOT EXISTS idx_af_orders_promotion_paid
  ON af_orders(promotion_queue_id,status,billing_type,created_at DESC);
