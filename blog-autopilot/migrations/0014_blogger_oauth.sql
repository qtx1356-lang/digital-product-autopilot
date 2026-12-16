CREATE TABLE IF NOT EXISTS blogger_oauth_states(
 state_hash TEXT PRIMARY KEY,
 expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS blogger_oauth_states_expiry ON blogger_oauth_states(expires_at);
CREATE TABLE IF NOT EXISTS blogger_oauth_credentials(
 id TEXT PRIMARY KEY CHECK(id='primary'),
 token_ciphertext TEXT NOT NULL,
 token_iv TEXT NOT NULL,
 blog_id TEXT NOT NULL,
 blog_url TEXT NOT NULL,
 connected_at TEXT NOT NULL
);

ALTER TABLE articles ADD COLUMN blogger_draft_status TEXT NOT NULL DEFAULT 'not_submitted' CHECK(blogger_draft_status IN ('not_submitted','submitting','submitted','failed'));
