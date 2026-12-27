-- Record verified manual publication destinations without triggering external posts.
ALTER TABLE af_promotion_queue ADD COLUMN publication_status TEXT NOT NULL DEFAULT 'not_posted'
  CHECK(publication_status IN ('not_posted','posted'));
ALTER TABLE af_promotion_queue ADD COLUMN published_url TEXT;
ALTER TABLE af_promotion_queue ADD COLUMN published_at TEXT;
CREATE INDEX IF NOT EXISTS idx_af_promotion_queue_publication
  ON af_promotion_queue(publication_status,published_at);
