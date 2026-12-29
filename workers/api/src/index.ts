/**
 * Worker entry. Static assets are served by Cloudflare before this code runs (except /api/*).
 *
 * Group-vote API (JSON only, errors as {error: {code, message}}):
 *   POST   /api/polls             create a poll → {id, adminToken} (linked to the account when signed in)
 *   GET    /api/polls/:id         poll + tallies + voters (404 when missing or expired)
 *   POST   /api/polls/:id/votes   upsert one ballot per voter name → same body as GET
 *   DELETE /api/polls/:id         creator deletes the poll (Authorization: Bearer <adminToken>)
 * A daily cron deletes expired polls and old rate-limit rows.
 *
 * Optional accounts (/api/auth/*, /api/me*) and feedback (/api/feedback) live in src/auth/routes.ts.
 */
import { Hono, type Context } from "hono";
import { getCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ZodType, ZodTypeDef } from "zod";
import {
  CreatePollBody,
  DAY_MS,
  LIMITS,
  POLL_ID_RE,
  VoteBody,
  allowOrigin,
  hourBucket,
  newAdminToken,
  parseOrigins,
  randomId,
  sha256,
  tally,
  unknownOption,
  voterKey,
  winner,
  zodMessage,
} from "./logic";
import { weather } from "./weather";
import { TOKEN_RE } from "./auth/core";
import { auth, sessionCookieName, type AuthEnv } from "./auth/routes";
import { authCleanup } from "./auth/store";

export interface Env extends AuthEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  ALLOWED_ORIGINS: string;
  TURNSTILE_SECRET?: string;
}

type C = Context<{ Bindings: Env }>;

/** Consistent error body. */
const fail = (c: C, status: ContentfulStatusCode, code: string, message: string) =>
  c.json({ error: { code, message } }, status);

const app = new Hono<{ Bindings: Env }>();
app.route("/api/weather", weather); // GET /api/weather – mounted before the /api/* middleware so it keeps its own CORS + cache headers

/* ------------------------------ middleware ------------------------------ */

// CORS only for local dev (Astro :4321 → wrangler dev :8787). In production site and API share one origin.
app.use(
  "/api/*",
  cors({
    origin: (origin, c: C) => allowOrigin(origin, parseOrigins(c.env.ALLOWED_ORIGINS)),
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true, // dev only: session cookie from :8787 while the site runs on :4321
    maxAge: 600,
  }),
);
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
});
const tooLarge = (c: Context) => fail(c as C, 413, "too_large", "Request body is too large");
const smallBody = bodyLimit({ maxSize: LIMITS.bodyBytes, onError: tooLarge });
// Synced saved trips (≤64 KB) and WebAuthn responses need more room than poll/vote bodies.
const syncBody = bodyLimit({ maxSize: 64 * 1024 + 1024, onError: tooLarge });
const passkeyBody = bodyLimit({ maxSize: 32 * 1024, onError: tooLarge });
app.use("/api/*", (c, next) => {
  const p = c.req.path;
  if (p.startsWith("/api/me/data/")) return syncBody(c, next);
  if (p.startsWith("/api/auth/passkey/")) return passkeyBody(c, next);
  return smallBody(c, next);
});

/* -------------------------------- helpers -------------------------------- */

/** Parse and validate a JSON body. Returns the data or an error Response. */
async function readJson<T>(c: C, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T | Response> {
  if (!(c.req.header("Content-Type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail(c, 415, "unsupported_media_type", "Send JSON with Content-Type: application/json");
  }
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return fail(c, 400, "bad_json", "Body is not valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return fail(c, 400, "invalid", zodMessage(parsed.error));
  return parsed.data;
}

/** Fixed-window rate limit per hashed client IP. Returns true when the request is allowed. */
async function rateLimit(c: C, action: "poll" | "vote", max: number): Promise<boolean> {
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  const bucket = hourBucket(Date.now());
  const key = `${action}:${await sha256(`${ip}|${bucket}`)}`;
  const row = await c.env.DB.prepare(
    `INSERT INTO rate_limits (key, bucket, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key, bucket) DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(key, bucket)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= max;
}

/** Verify a Turnstile token – only when TURNSTILE_SECRET is configured. */
async function turnstileOk(c: C, token: string | undefined): Promise<boolean> {
  const secret = c.env.TURNSTILE_SECRET;
  if (!secret) return true;
  if (!token) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  const ip = c.req.header("CF-Connecting-IP");
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

interface PollRow {
  id: string;
  title: string;
  creator_name: string;
  options: string;
  origin_id: string | null;
  days: number | null;
  month: number | null;
  created_at: number;
  expires_at: number;
}
interface VoteRow {
  voter_name: string;
  votes: string;
  note: string | null;
  updated_at: number;
}

/** Public poll view: poll, tallies, winner (null = no votes yet or tie) and voters. */
async function loadPoll(db: D1Database, id: string, now: number) {
  const p = await db
    .prepare(
      "SELECT id, title, creator_name, options, origin_id, days, month, created_at, expires_at FROM polls WHERE id = ?1 AND expires_at > ?2",
    )
    .bind(id, now)
    .first<PollRow>();
  if (!p) return null;
  const { results } = await db
    .prepare("SELECT voter_name, votes, note, updated_at FROM votes WHERE poll_id = ?1 ORDER BY updated_at ASC")
    .bind(id)
    .all<VoteRow>();
  const options = JSON.parse(p.options) as string[];
  const voters = results.map((v) => ({
    name: v.voter_name,
    note: v.note ?? undefined,
    votes: JSON.parse(v.votes) as Record<string, 1 | -1>,
    time: new Date(v.updated_at).toISOString(),
  }));
  const tallies = tally(
    options,
    voters.map((v) => v.votes),
  );
  return {
    poll: {
      id: p.id,
      title: p.title,
      creatorName: p.creator_name,
      options,
      originId: p.origin_id ?? undefined,
      days: p.days ?? undefined,
      month: p.month ?? undefined,
      createdAt: new Date(p.created_at).toISOString(),
      expiresAt: new Date(p.expires_at).toISOString(),
    },
    tallies,
    winner: winner(options, tallies),
    voters,
    maxVoters: LIMITS.maxVoters,
  };
}

/** Delete expired polls (and their votes) plus rate-limit rows from earlier hours. */
export async function cleanup(db: D1Database, now = Date.now()) {
  const res = await db.batch([
    db.prepare("DELETE FROM votes WHERE poll_id IN (SELECT id FROM polls WHERE expires_at <= ?1)").bind(now),
    db.prepare("DELETE FROM polls WHERE expires_at <= ?1").bind(now),
    db.prepare("DELETE FROM rate_limits WHERE bucket < ?1").bind(hourBucket(now)),
  ]);
  return { votes: res[0]?.meta.changes ?? 0, polls: res[1]?.meta.changes ?? 0, rateLimits: res[2]?.meta.changes ?? 0 };
}

/**
 * Signed-in user id for the request, or null. Read-only lookup (no sliding refresh – that, and its cookie
 * update, stay with the /api/me routes), so creating a poll never changes the session.
 */
async function sessionUserId(c: C): Promise<string | null> {
  const token = getCookie(c, sessionCookieName(new URL(c.req.url).protocol === "https:"));
  if (!token || !TOKEN_RE.test(token)) return null;
  const row = await c.env.DB.prepare("SELECT user_id FROM sessions WHERE token_hash = ?1 AND expires_at > ?2")
    .bind(await sha256(token), Date.now())
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}

/* --------------------------------- routes --------------------------------- */

app.get("/api/health", (c) => c.json({ ok: true, time: new Date().toISOString() }));

app.post("/api/polls", async (c) => {
  const body = await readJson(c, CreatePollBody);
  if (body instanceof Response) return body;
  if (!(await turnstileOk(c, body.turnstileToken))) return fail(c, 403, "captcha", "Please complete the check and try again");
  if (!(await rateLimit(c, "poll", LIMITS.pollsPerHour))) {
    return fail(c, 429, "rate_limited", "Too many polls from your network. Try again in an hour.");
  }
  const id = randomId(10);
  const adminToken = newAdminToken();
  const now = Date.now();
  // signed in → the poll is linked to the account right away (shows under /api/me/polls on every device)
  const userId = await sessionUserId(c);
  await c.env.DB.prepare(
    `INSERT INTO polls (id, title, creator_name, options, origin_id, days, month, admin_token_hash, created_at, expires_at, user_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
  )
    .bind(
      id,
      body.title,
      body.creatorName,
      JSON.stringify(body.options),
      body.originId ?? null,
      body.days ?? null,
      body.month ?? null,
      await sha256(adminToken),
      now,
      now + LIMITS.pollTtlDays * DAY_MS,
      userId,
    )
    .run();
  return c.json({ id, adminToken, expiresAt: new Date(now + LIMITS.pollTtlDays * DAY_MS).toISOString() }, 201);
});

app.get("/api/polls/:id", async (c) => {
  const id = c.req.param("id");
  if (!POLL_ID_RE.test(id)) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  const data = await loadPoll(c.env.DB, id, Date.now());
  if (!data) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  return c.json(data);
});

app.post("/api/polls/:id/votes", async (c) => {
  const id = c.req.param("id");
  if (!POLL_ID_RE.test(id)) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  const body = await readJson(c, VoteBody);
  if (body instanceof Response) return body;
  const db = c.env.DB;
  const now = Date.now();
  const poll = await db
    .prepare("SELECT options FROM polls WHERE id = ?1 AND expires_at > ?2")
    .bind(id, now)
    .first<{ options: string }>();
  if (!poll) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  const bad = unknownOption(body.votes, JSON.parse(poll.options) as string[]);
  if (bad) return fail(c, 400, "invalid", `votes: "${bad}" is not an option of this poll`);
  if (!(await rateLimit(c, "vote", LIMITS.votesPerHour))) {
    return fail(c, 429, "rate_limited", "Too many votes from your network. Try again in an hour.");
  }
  const key = voterKey(body.voterName);
  const count = await db
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(voter_key = ?2), 0) AS mine FROM votes WHERE poll_id = ?1")
    .bind(id, key)
    .first<{ n: number; mine: number }>();
  if (count && !count.mine && count.n >= LIMITS.maxVoters) {
    return fail(c, 409, "poll_full", `This poll already has ${LIMITS.maxVoters} voters`);
  }
  await db
    .prepare(
      `INSERT INTO votes (poll_id, voter_key, voter_name, votes, note, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (poll_id, voter_key) DO UPDATE SET
         voter_name = excluded.voter_name, votes = excluded.votes, note = excluded.note, updated_at = excluded.updated_at`,
    )
    .bind(id, key, body.voterName, JSON.stringify(body.votes), body.note || null, now)
    .run();
  const data = await loadPoll(db, id, now);
  if (!data) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  return c.json(data);
});

app.delete("/api/polls/:id", async (c) => {
  const id = c.req.param("id");
  const token = (c.req.header("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!POLL_ID_RE.test(id) || !token) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  const hash = await sha256(token);
  const row = await c.env.DB.prepare("SELECT 1 AS ok FROM polls WHERE id = ?1 AND admin_token_hash = ?2")
    .bind(id, hash)
    .first();
  if (!row) return fail(c, 404, "not_found", "This poll does not exist or has expired");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM votes WHERE poll_id = ?1").bind(id),
    c.env.DB.prepare("DELETE FROM polls WHERE id = ?1").bind(id),
  ]);
  return c.body(null, 204);
});

// Optional accounts + feedback.
app.route("/", auth);

app.all("/api/*", (c) => fail(c, 404, "not_found", "Unknown API route"));

app.onError((err, c) => {
  console.error(err);
  return fail(c as C, 500, "internal", "Something went wrong. Please try again.");
});

// Anything else that reaches the Worker → static assets.
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  /** Daily cron ("0 3 * * *"): delete expired polls, sessions, sign-in links – we keep data no longer than needed. */
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(cleanup(env.DB).then((r) => console.log("cleanup", JSON.stringify(r))));
    ctx.waitUntil(authCleanup(env.DB).then((r) => console.log("auth cleanup", JSON.stringify(r))));
  },
} satisfies ExportedHandler<Env>;
