-- Append-only, privacy-minimized order lifecycle history.
CREATE TABLE IF NOT EXISTS af_order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES af_orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('cancelled','expired','payment_failed','paid','refunded')),
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor TEXT NOT NULL CHECK (actor IN ('system','buyer','authorized_owner','verified_payment_provider')),
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_af_order_events_order_created
  ON af_order_events(order_id, created_at ASC, id ASC);

CREATE TRIGGER IF NOT EXISTS trg_af_order_events_no_update
BEFORE UPDATE ON af_order_events
BEGIN
  SELECT RAISE(ABORT, 'Order audit events are immutable.');
END;
CREATE TRIGGER IF NOT EXISTS trg_af_order_events_no_delete
BEFORE DELETE ON af_order_events
BEGIN
  SELECT RAISE(ABORT, 'Order audit events cannot be deleted.');
END;
