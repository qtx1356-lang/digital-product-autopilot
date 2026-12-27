-- Prevent duplicate LinkedIn publication attempts after an ambiguous network/API result.
ALTER TABLE af_promotion_queue ADD COLUMN publication_lock_token TEXT;
ALTER TABLE af_promotion_queue ADD COLUMN publication_attempted_at TEXT;
CREATE INDEX IF NOT EXISTS idx_af_promotion_queue_publication_lock
  ON af_promotion_queue(publication_lock_token,publication_attempted_at);
