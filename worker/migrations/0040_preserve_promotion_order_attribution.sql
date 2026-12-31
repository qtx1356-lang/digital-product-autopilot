-- Campaign IDs are the durable join key for verified order attribution.
-- Do not allow deleting a campaign after an order has captured it; migration 0039's
-- ON DELETE SET NULL remains a compatibility fallback, but must not erase history.
CREATE TRIGGER IF NOT EXISTS af_promotion_queue_preserve_order_attribution
BEFORE DELETE ON af_promotion_queue
WHEN EXISTS (
  SELECT 1 FROM af_orders
  WHERE promotion_queue_id = OLD.id
)
BEGIN
  SELECT RAISE(ABORT, 'promotion campaign has attributed orders and cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS af_promotion_queue_preserve_order_attribution_id
BEFORE UPDATE OF id ON af_promotion_queue
WHEN NEW.id <> OLD.id
  AND EXISTS (
    SELECT 1 FROM af_orders
    WHERE promotion_queue_id = OLD.id
  )
BEGIN
  SELECT RAISE(ABORT, 'promotion campaign ID has attributed orders and cannot be changed');
END;
