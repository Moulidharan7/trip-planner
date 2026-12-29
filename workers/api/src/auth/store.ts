/**
 * D1 access for accounts: users, identities, sessions, short-lived challenges, rate limits, cleanup.
 * Raw tokens never reach the DB – only their SHA-256.
 */
import { randomId } from "../logic";
import { AUTH, DAY_MS, MINUTE_MS, newToken, sha256 } from "./core";

export interface UserRow {
  id: string;
  email: string | null;
  email_verified: number;
  name: string | null;
  avatar_url: string | null;
  created_at: number;
  last_seen_at: number;
}

export type Provider = "google" | "email" | "passkey";

/* ------------------------------- sessions ------------------------------- */

/** Create a session; returns the raw token for the cookie (stored hashed). */
export async function createSession(db: D1Database, userId: string, device: string, now = Date.now()) {
  const token = newToken();
  const expiresAt = now + AUTH.sessionDays * DAY_MS;
  await db.batch([
    db
      .prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(await sha256(token), userId, now, expiresAt, device),
    db.prepare("UPDATE users SET last_seen_at = ?2 WHERE id = ?1").bind(userId, now),
  ]);
  return { token, expiresAt };
}

/**
 * Look up a session by raw token. Expired sessions count as missing. When the expiry is more than a day
 * old (sliding window) it is pushed forward; `refreshed` tells the caller to re-send the cookie.
 */
export async function readSession(db: D1Database, token: string, now = Date.now()) {
  const hash = await sha256(token);
  const row = await db
    .prepare(
      `SELECT s.expires_at, u.id, u.email, u.email_verified, u.name, u.avatar_url, u.created_at, u.last_seen_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
    )
    .bind(hash, now)
    .first<UserRow & { expires_at: number }>();
  if (!row) return null;
  const { expires_at, ...user } = row;
  const fresh = now + AUTH.sessionDays * DAY_MS;
  let expiresAt = expires_at;
  if (fresh - expires_at > AUTH.sessionRefreshMs) {
    expiresAt = fresh;
    await db.batch([
      db.prepare("UPDATE sessions SET expires_at = ?2 WHERE token_hash = ?1").bind(hash, fresh),
      db.prepare("UPDATE users SET last_seen_at = ?2 WHERE id = ?1").bind(user.id, now),
    ]);
  }
  return { user: user as UserRow, hash, expiresAt, refreshed: expiresAt !== expires_at };
}

export async function deleteSession(db: D1Database, token: string) {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(await sha256(token)).run();
}

/* -------------------------------- users -------------------------------- */

export interface IdentityInput {
  provider: Provider;
  providerId: string;
  /** Verified email (Google / magic link). */
  email?: string;
  name?: string;
  avatarUrl?: string;
}

/**
 * Find the user for a sign-in identity, or link/create one:
 * 1. identity already known → that user (fills missing name/avatar);
 * 2. a user with the same verified email exists → link to them (both proved control of the address);
 * 3. someone is signed in on this browser → add the identity to their account;
 * 4. otherwise create a new user.
 */
export async function upsertUserForIdentity(
  db: D1Database,
  input: IdentityInput,
  currentUserId?: string,
  now = Date.now(),
): Promise<string> {
  const known = await db
    .prepare("SELECT user_id FROM identities WHERE provider = ?1 AND provider_id = ?2")
    .bind(input.provider, input.providerId)
    .first<{ user_id: string }>();
  let userId = known?.user_id;
  if (!userId && input.email) {
    const byEmail = await db
      .prepare("SELECT id FROM users WHERE email = ?1 AND email_verified = 1")
      .bind(input.email)
      .first<{ id: string }>();
    userId = byEmail?.id;
  }
  if (!userId && currentUserId) userId = currentUserId;
  const stmts: D1PreparedStatement[] = [];
  if (!userId) {
    userId = randomId(16);
    stmts.push(
      db
        .prepare(
          "INSERT INTO users (id, email, email_verified, name, avatar_url, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        )
        .bind(userId, input.email ?? null, input.email ? 1 : 0, input.name ?? null, input.avatarUrl ?? null, now),
    );
  } else {
    // Fill gaps only – never overwrite what the user already has. Email only if no other user owns it.
    stmts.push(
      db
        .prepare(
          `UPDATE users SET
             name = COALESCE(name, ?2),
             avatar_url = COALESCE(avatar_url, ?3),
             email = CASE WHEN email IS NULL AND ?4 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE email = ?4) THEN ?4 ELSE email END,
             email_verified = CASE WHEN email IS NULL AND ?4 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE email = ?4) THEN 1 ELSE email_verified END
           WHERE id = ?1`,
        )
        .bind(userId, input.name ?? null, input.avatarUrl ?? null, input.email ?? null),
    );
  }
  if (!known) {
    stmts.push(
      db
        .prepare("INSERT OR IGNORE INTO identities (provider, provider_id, user_id, created_at) VALUES (?1, ?2, ?3, ?4)")
        .bind(input.provider, input.providerId, userId, now),
    );
  }
  await db.batch(stmts);
  return userId;
}

/** Delete a user and everything that belongs to them. Polls stay (shared with friends) but lose user_id. */
export async function deleteUser(db: D1Database, userId: string) {
  await db.batch([
    db.prepare("UPDATE polls SET user_id = NULL WHERE user_id = ?1").bind(userId),
    db.prepare("UPDATE feedback SET user_id = NULL WHERE user_id = ?1").bind(userId),
    db.prepare("DELETE FROM user_data WHERE user_id = ?1").bind(userId),
    db.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(userId),
    db.prepare("DELETE FROM passkeys WHERE user_id = ?1").bind(userId),
    db.prepare("DELETE FROM identities WHERE user_id = ?1").bind(userId),
    db.prepare("DELETE FROM users WHERE id = ?1").bind(userId),
  ]);
}

/* ------------------------------ challenges ------------------------------ */

/** Store short-lived flow state; returns the raw id for an HttpOnly cookie. */
export async function putChallenge(db: D1Database, kind: string, data: unknown, now = Date.now()) {
  const id = newToken(24);
  await db
    .prepare("INSERT INTO auth_challenges (id_hash, kind, data, expires_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(await sha256(id), kind, JSON.stringify(data), now + AUTH.challengeMinutes * MINUTE_MS)
    .run();
  return id;
}

/** Fetch and delete (single use) a challenge of the given kind. Expired or missing → null. */
export async function takeChallenge<T>(db: D1Database, kind: string, id: string, now = Date.now()): Promise<T | null> {
  const row = await db
    .prepare("DELETE FROM auth_challenges WHERE id_hash = ?1 AND kind = ?2 RETURNING data, expires_at")
    .bind(await sha256(id), kind)
    .first<{ data: string; expires_at: number }>();
  if (!row || row.expires_at <= now) return null;
  return JSON.parse(row.data) as T;
}

/* ------------------------------ rate limits ------------------------------ */

/** Fixed one-hour window counter in the shared rate_limits table. Returns true when allowed. */
export async function hit(db: D1Database, action: string, subject: string, max: number, now = Date.now()) {
  const bucket = Math.floor(now / (60 * MINUTE_MS));
  const key = `${action}:${await sha256(`${subject}|${bucket}`)}`;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, bucket, count) VALUES (?1, ?2, 1)
       ON CONFLICT (key, bucket) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(key, bucket)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= max;
}

/* -------------------------------- cleanup -------------------------------- */

/** Daily cron: expired sessions, magic links, challenges; feedback older than a year. */
export async function authCleanup(db: D1Database, now = Date.now()) {
  const res = await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(now),
    db.prepare("DELETE FROM login_tokens WHERE expires_at <= ?1").bind(now),
    db.prepare("DELETE FROM auth_challenges WHERE expires_at <= ?1").bind(now),
    db.prepare("DELETE FROM feedback WHERE created_at <= ?1").bind(now - 365 * DAY_MS),
  ]);
  return {
    sessions: res[0]?.meta.changes ?? 0,
    loginTokens: res[1]?.meta.changes ?? 0,
    challenges: res[2]?.meta.changes ?? 0,
    feedback: res[3]?.meta.changes ?? 0,
  };
}
