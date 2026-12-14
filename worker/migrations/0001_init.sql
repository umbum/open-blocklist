-- 0001_init.sql
-- Private contributor ledger and one-time agent upload tokens.

CREATE TABLE IF NOT EXISTS contributors (
  participant_hash TEXT NOT NULL,
  platform TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (participant_hash, platform)
);

CREATE TABLE IF NOT EXISTS blocked_entries (
  participant_hash TEXT NOT NULL,
  platform TEXT NOT NULL,
  account_key TEXT NOT NULL,
  platform_id TEXT,
  handle TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (participant_hash, platform, account_key)
);

CREATE INDEX IF NOT EXISTS idx_blocked_entries_platform_key
  ON blocked_entries (platform, account_key);

CREATE TABLE IF NOT EXISTS upload_tokens (
  token_hash TEXT PRIMARY KEY,
  participant_hash TEXT NOT NULL,
  platform TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_upload_tokens_expires_at
  ON upload_tokens (expires_at);
