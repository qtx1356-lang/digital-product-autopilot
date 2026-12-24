-- Durable promotion planning queue. This stores operator-reviewed plans only;
-- it does not grant permission to publish or trigger external platform actions.
CREATE TABLE IF NOT EXISTS af_promotion_queue (
  id TEXT PRIMARY KEY,
  promotion_id TEXT NOT NULL UNIQUE REFERENCES af_promotion_drafts(id) ON DELETE CASCADE,
  listing_id TEXT NOT NULL REFERENCES af_listings(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK(status IN ('pending_review','approved','cancelled')),
  readiness_status TEXT NOT NULL
    CHECK(readiness_status IN ('draft_only','ready_for_operator_review')),
  readiness_json TEXT NOT NULL DEFAULT '{}',
  dedupe_key TEXT NOT NULL UNIQUE CHECK(length(dedupe_key)=64),
  operator_reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_af_promotion_queue_status_schedule
  ON af_promotion_queue(status,scheduled_at);
CREATE INDEX IF NOT EXISTS idx_af_promotion_queue_listing
  ON af_promotion_queue(listing_id,created_at DESC);
