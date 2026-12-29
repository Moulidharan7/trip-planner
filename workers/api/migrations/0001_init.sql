-- Group votes. Polls expire after 60 days; a daily cron deletes them with their votes (privacy – DPDP).
-- No accounts, no emails, no raw IPs: only display names typed by users and hashed rate-limit keys.

CREATE TABLE polls (
  id               TEXT PRIMARY KEY,          -- 10-char random id (unguessable)
  title            TEXT NOT NULL,
  creator_name     TEXT NOT NULL,
  options          TEXT NOT NULL,             -- JSON array of destination ids (2..5)
  origin_id        TEXT,
  days             INTEGER,
  month            INTEGER,
  admin_token_hash TEXT NOT NULL,             -- SHA-256 of the admin token returned once to the creator
  created_at       INTEGER NOT NULL,          -- epoch ms
  expires_at       INTEGER NOT NULL           -- epoch ms
);
CREATE INDEX polls_expires_at ON polls (expires_at);

CREATE TABLE votes (
  poll_id    TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
  voter_key  TEXT NOT NULL,                   -- lower-cased, space-collapsed name: one ballot per name
  voter_name TEXT NOT NULL,
  votes      TEXT NOT NULL,                   -- JSON {destinationId: 1 | -1}
  note       TEXT,
  updated_at INTEGER NOT NULL,                -- epoch ms
  PRIMARY KEY (poll_id, voter_key)
);

CREATE TABLE rate_limits (
  key    TEXT NOT NULL,                       -- "<action>:<sha256(ip)>"
  bucket INTEGER NOT NULL,                    -- hour number since epoch
  count  INTEGER NOT NULL,
  PRIMARY KEY (key, bucket)
);
