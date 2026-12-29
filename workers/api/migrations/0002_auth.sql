-- Optional accounts (Google, email magic link, passkey) + in-app feedback.
-- Privacy (DPDP): minimum personal data. Tokens are stored only as SHA-256 hashes, never raw.
-- Deleting an account removes every row below that belongs to the user; polls stay but lose user_id.

CREATE TABLE users (
  id             TEXT PRIMARY KEY,            -- 16-char random id
  email          TEXT UNIQUE,                 -- lower-cased; NULL for passkey-only accounts
  email_verified INTEGER NOT NULL DEFAULT 0,
  name           TEXT,
  avatar_url     TEXT,                        -- Google profile photo URL (https only)
  created_at     INTEGER NOT NULL,            -- epoch ms
  last_seen_at   INTEGER NOT NULL
);

-- One row per sign-in method. provider_id: Google "sub", lower-cased email, or passkey credential id.
CREATE TABLE identities (
  provider    TEXT NOT NULL CHECK (provider IN ('google', 'email', 'passkey')),
  provider_id TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_id)
);
CREATE INDEX identities_user ON identities (user_id);

CREATE TABLE passkeys (
  credential_id TEXT PRIMARY KEY,             -- base64url
  user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  public_key    TEXT NOT NULL,                -- base64url COSE public key
  counter       INTEGER NOT NULL DEFAULT 0,
  transports    TEXT,                         -- JSON array
  created_at    INTEGER NOT NULL,
  last_used_at  INTEGER
);
CREATE INDEX passkeys_user ON passkeys (user_id);

CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,              -- SHA-256 of the cookie value
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,              -- sliding: refreshed at most once a day
  user_agent   TEXT                           -- coarse label only, e.g. "Chrome on Android"
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

-- Email magic links: 15 minutes, single use.
CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  next       TEXT NOT NULL,
  lang       TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX login_tokens_expires ON login_tokens (expires_at);

-- Short-lived state for Google OAuth (state → PKCE verifier) and WebAuthn challenges.
-- The browser holds the random id in an HttpOnly cookie, so a flow can only be finished by the browser that began it.
CREATE TABLE auth_challenges (
  id_hash    TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,                   -- google | passkey-reg | passkey-auth
  data       TEXT NOT NULL,                   -- JSON
  expires_at INTEGER NOT NULL
);
CREATE INDEX auth_challenges_expires ON auth_challenges (expires_at);

-- Synced data per user: key "saved" (saved trips) or "prefs" (city/place/language).
CREATE TABLE user_data (
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key        TEXT NOT NULL,
  json       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- "My polls": set when a signed-in creator claims a poll with its admin token.
ALTER TABLE polls ADD COLUMN user_id TEXT;
CREATE INDEX polls_user ON polls (user_id);

-- In-app feedback (replaces GitHub issue links). Deleted after 365 days by the daily cron.
CREATE TABLE feedback (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('data', 'bug', 'idea')),
  message    TEXT NOT NULL,
  page       TEXT,
  contact    TEXT,
  user_id    TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX feedback_created ON feedback (created_at);
