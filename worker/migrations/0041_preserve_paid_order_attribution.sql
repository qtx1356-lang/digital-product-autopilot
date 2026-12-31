-- A paid order and its original campaign attribution are financial provenance.
-- Keep them immutable so analytics, payment events, and entitlement history cannot be erased.
CREATE TRIGGER IF NOT EXISTS af_orders_preserve_paid_and_attributed_records
BEFORE DELETE ON af_orders
WHEN OLD.status = 'paid' OR OLD.promotion_queue_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'paid or campaign-attributed orders cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS af_orders_preserve_campaign_attribution
BEFORE UPDATE OF promotion_queue_id, attribution_source, attribution_medium, attribution_captured_at
ON af_orders
WHEN OLD.promotion_queue_id IS NOT NULL
  AND (
    NEW.promotion_queue_id IS NOT OLD.promotion_queue_id
    OR NEW.attribution_source IS NOT OLD.attribution_source
    OR NEW.attribution_medium IS NOT OLD.attribution_medium
    OR NEW.attribution_captured_at IS NOT OLD.attribution_captured_at
  )
BEGIN
  SELECT RAISE(ABORT, 'verified campaign attribution is immutable');
END;
