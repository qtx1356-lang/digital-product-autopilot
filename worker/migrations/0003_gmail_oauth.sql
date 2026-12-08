CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gmail_connection (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  encrypted_refresh_token TEXT NOT NULL,
  connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
