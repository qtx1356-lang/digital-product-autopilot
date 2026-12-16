CREATE TABLE IF NOT EXISTS subscriber_verification_tokens(
 id TEXT PRIMARY KEY,
 subscriber_id TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL,
 used_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(subscriber_id) REFERENCES subscribers(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS subscriber_tokens_active ON subscriber_verification_tokens(subscriber_id,expires_at,used_at);
