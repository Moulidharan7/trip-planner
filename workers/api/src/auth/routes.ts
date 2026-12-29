/**
 * Optional accounts + feedback. Mounted on the main Worker app (see src/index.ts). All JSON errors use
 * the same {error: {code, message}} shape as the vote API.
 *
 *   GET    /api/auth/config                 which sign-in methods are enabled
 *   GET    /api/auth/google/start?next=     → Google (OAuth 2.0 code flow + PKCE + state cookie)
 *   GET    /api/auth/google/callback        ← Google; creates a session, redirects to `next`
 *   POST   /api/auth/email/start            {email, next, lang} → magic link via Brevo (always "check inbox")
 *   GET    /api/auth/email/verify?token=    → /signin#verify=<token> (token is used by a POST, so link
 *                                             scanners that only GET cannot burn it)
 *   POST   /api/auth/email/verify           {token} → session → {next}
 *   POST   /api/auth/passkey/register/options|verify   sign up with a passkey, or add one when signed in
 *   POST   /api/auth/passkey/login/options|verify      sign in with a passkey (discoverable credentials)
 *   POST   /api/auth/logout
 *   GET    /api/me                          current user or 401
 *   GET    /api/me/data/:key  PUT …         synced "saved" | "prefs" JSON
 *   GET    /api/me/polls                    polls claimed by this user
 *   POST   /api/me/polls/claim              {polls: [{id, adminToken}]} → link polls created on this device
 *   DELETE /api/me/passkeys/:id             remove a passkey (not the last sign-in method)
 *   DELETE /api/me                          delete the account and its data
 *   POST   /api/feedback                    in-app feedback form
 */
import { Hono, type Context, type Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z, type ZodType, type ZodTypeDef } from "zod";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { parseOrigins, randomId, zodMessage } from "../logic";
import {
  AUTH,
  ClaimPollsBody,
  DATA_SCHEMAS,
  EmailStartBody,
  FeedbackBody,
  MINUTE_MS,
  PasskeyRegisterOptionsBody,
  TOKEN_RE,
  TokenBody,
  asLang,
  b64url,
  checkGoogleClaims,
  decodeJwtPayload,
  deviceLabel,
  fromB64url,
  isDataKey,
  langPath,
  magicLinkEmail,
  newToken,
  originAllowed,
  pkceChallenge,
  safeEqual,
  sanitizeNext,
  sha256,
  type Lang,
} from "./core";
import {
  createSession,
  deleteSession,
  deleteUser,
  hit,
  putChallenge,
  readSession,
  takeChallenge,
  upsertUserForIdentity,
  type UserRow,
} from "./store";

/** Bindings used by the auth routes. Secrets: GOOGLE_CLIENT_SECRET, BREVO_API_KEY (never in the repo). */
export interface AuthEnv {
  DB: D1Database;
  ALLOWED_ORIGINS: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
}

type C = Context<{ Bindings: AuthEnv }>;

export const RP_NAME = "Trippick";
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const BREVO_SEND = "https://api.brevo.com/v3/smtp/email";
const HINT_COOKIE = "tp_auth";
const OAUTH_COOKIE = "tp_oauth";
const WEBAUTHN_COOKIE = "tp_wa";

/** Which optional methods are configured. Passkeys need no configuration. */
export function enabledMethods(env: AuthEnv) {
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    email: Boolean(env.BREVO_API_KEY && env.EMAIL_FROM),
    passkey: true,
  };
}

/* -------------------------------- helpers -------------------------------- */

const fail = (c: C, status: ContentfulStatusCode, code: string, message: string) =>
  c.json({ error: { code, message } }, status);

const selfUrl = (c: C) => new URL(c.req.url);
const isHttps = (c: C) => selfUrl(c).protocol === "https:";
/** `__Host-` cookies need HTTPS; `wrangler dev` runs on plain http://localhost. */
export const sessionCookieName = (https: boolean) => (https ? "__Host-tp_session" : "tp_session");
const clientIp = (c: C) => c.req.header("CF-Connecting-IP") ?? "unknown";
const expectedOrigins = (c: C) => [selfUrl(c).origin, ...parseOrigins(c.env.ALLOWED_ORIGINS)];

/** Per-route CSRF guard for POST/PUT/DELETE: Origin must be this site (or a configured dev origin). */
async function sameOrigin(c: C, next: Next) {
  const ok = originAllowed(
    c.req.header("Origin"),
    c.req.url,
    parseOrigins(c.env.ALLOWED_ORIGINS),
    c.req.header("Sec-Fetch-Site"),
  );
  if (!ok) return fail(c, 403, "bad_origin", "Request blocked (cross-site)");
  await next();
}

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

function shortCookie(c: C, name: string, value: string, path: string) {
  setCookie(c, name, value, { httpOnly: true, secure: isHttps(c), sameSite: "Lax", path, maxAge: 10 * 60 });
}

/**
 * Session cookie (HttpOnly) + a readable hint cookie `tp_auth` (no secret: 12 hex chars of the token hash)
 * that lets the static site skip the /api/me request entirely for signed-out visitors.
 */
async function setSessionCookies(c: C, token: string, expiresAt: number, hash?: string) {
  const secure = isHttps(c);
  const maxAge = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  setCookie(c, sessionCookieName(secure), token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge });
  const hint = (hash ?? (await sha256(token))).slice(0, 12);
  setCookie(c, HINT_COOKIE, hint, { secure, sameSite: "Lax", path: "/", maxAge });
}

function clearSessionCookies(c: C) {
  const secure = isHttps(c);
  deleteCookie(c, sessionCookieName(secure), { path: "/", secure });
  deleteCookie(c, HINT_COOKIE, { path: "/", secure });
}

/** Current session (refreshing the sliding expiry and cookies when due), or null. */
async function session(c: C) {
  const token = getCookie(c, sessionCookieName(isHttps(c)));
  if (!token || !TOKEN_RE.test(token)) return null;
  const s = await readSession(c.env.DB, token);
  if (!s) return null;
  if (s.refreshed) await setSessionCookies(c, token, s.expiresAt, s.hash);
  return s;
}

async function startSession(c: C, userId: string) {
  const { token, expiresAt } = await createSession(c.env.DB, userId, deviceLabel(c.req.header("User-Agent")));
  await setSessionCookies(c, token, expiresAt);
}

/** Public shape of a user. */
const publicUser = (u: UserRow) => ({
  id: u.id,
  name: u.name ?? undefined,
  email: u.email ?? undefined,
  avatarUrl: u.avatar_url ?? undefined,
  createdAt: new Date(u.created_at).toISOString(),
});

/** Redirect back to the sign-in page with an error code (keeps `next`). */
function signinError(c: C, lang: Lang, code: string, next = "/") {
  const q = new URLSearchParams({ error: code });
  if (next !== "/") q.set("next", next);
  return c.redirect(`${langPath("/signin", lang)}?${q}`, 302);
}

/* ------------------------------ the routes ------------------------------ */

export const auth = new Hono<{ Bindings: AuthEnv }>();

auth.get("/api/auth/config", (c) => c.json(enabledMethods(c.env)));

/* --------------------------------- Google --------------------------------- */

auth.get("/api/auth/google/start", async (c) => {
  const lang = asLang(c.req.query("lang"));
  const next = sanitizeNext(c.req.query("next"));
  if (!enabledMethods(c.env).google) return signinError(c, lang, "unavailable", next);
  if (!(await hit(c.env.DB, "google", clientIp(c), AUTH.googlePerIp))) return signinError(c, lang, "rate_limited", next);
  const verifier = newToken(48);
  const state = await putChallenge(c.env.DB, "google", { verifier, next, lang });
  shortCookie(c, OAUTH_COOKIE, state, "/api/auth/google");
  const q = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${selfUrl(c).origin}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return c.redirect(`${GOOGLE_AUTH}?${q}`, 302);
});

auth.get("/api/auth/google/callback", async (c) => {
  const state = c.req.query("state") ?? "";
  const cookie = getCookie(c, OAUTH_COOKIE) ?? "";
  deleteCookie(c, OAUTH_COOKIE, { path: "/api/auth/google", secure: isHttps(c) });
  if (!state || !cookie || !TOKEN_RE.test(state) || !safeEqual(state, cookie)) return signinError(c, "en", "google");
  const flow = await takeChallenge<{ verifier: string; next: string; lang: Lang }>(c.env.DB, "google", state);
  if (!flow) return signinError(c, "en", "expired");
  const { verifier, next, lang } = flow;
  if (c.req.query("error")) return signinError(c, lang, "cancelled", next);
  const code = c.req.query("code");
  if (!code || !enabledMethods(c.env).google) return signinError(c, lang, "google", next);

  let idToken: string | undefined;
  try {
    const res = await fetch(GOOGLE_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: c.env.GOOGLE_CLIENT_ID!,
        client_secret: c.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${selfUrl(c).origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    if (res.ok) idToken = ((await res.json()) as { id_token?: string }).id_token;
    else console.warn("google token exchange failed", res.status);
  } catch {
    console.warn("google token exchange error");
  }
  const claims = idToken ? checkGoogleClaims(decodeJwtPayload(idToken), c.env.GOOGLE_CLIENT_ID!) : null;
  if (!claims) return signinError(c, lang, "google", next);

  const current = await session(c);
  const userId = await upsertUserForIdentity(
    c.env.DB,
    { provider: "google", providerId: claims.sub, email: claims.email, name: claims.name, avatarUrl: claims.picture },
    current?.user.id,
  );
  await startSession(c, userId);
  return c.redirect(next, 302);
});

/* ------------------------------- magic link ------------------------------- */

auth.post("/api/auth/email/start", sameOrigin, async (c) => {
  const body = await readJson(c, EmailStartBody);
  if (body instanceof Response) return body;
  if (!enabledMethods(c.env).email) return fail(c, 503, "unavailable", "Email sign-in is not available right now");
  const db = c.env.DB;
  if (
    !(await hit(db, "email-ip", clientIp(c), AUTH.emailPerIp)) ||
    !(await hit(db, "email-to", body.email, AUTH.emailPerAddress))
  ) {
    return fail(c, 429, "rate_limited", "Too many sign-in emails. Try again in an hour.");
  }
  const lang = asLang(body.lang);
  const token = newToken();
  await db
    .prepare("INSERT INTO login_tokens (token_hash, email, next, lang, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)")
    .bind(await sha256(token), body.email, sanitizeNext(body.next), lang, Date.now() + AUTH.magicLinkMinutes * MINUTE_MS)
    .run();
  const link = `${selfUrl(c).origin}/api/auth/email/verify?token=${token}`;
  const mail = magicLinkEmail(link, lang);
  let sent = false;
  try {
    const res = await fetch(BREVO_SEND, {
      method: "POST",
      headers: { "api-key": c.env.BREVO_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { email: c.env.EMAIL_FROM, name: c.env.EMAIL_FROM_NAME || "Trippick" },
        to: [{ email: body.email }],
        subject: mail.subject,
        textContent: mail.text,
        htmlContent: mail.html,
      }),
    });
    sent = res.ok;
    if (!sent) console.warn("brevo send failed", res.status);
  } catch {
    console.warn("brevo send error");
  }
  if (!sent) return fail(c, 502, "send_failed", "We couldn't send the email. Please try again in a few minutes.");
  // Same answer for new and existing addresses (no account enumeration).
  return c.json({ ok: true });
});

auth.get("/api/auth/email/verify", async (c) => {
  c.header("Referrer-Policy", "no-referrer");
  const token = c.req.query("token") ?? "";
  if (!TOKEN_RE.test(token)) return signinError(c, "en", "link");
  const row = await c.env.DB.prepare(
    "SELECT lang FROM login_tokens WHERE token_hash = ?1 AND used = 0 AND expires_at > ?2",
  )
    .bind(await sha256(token), Date.now())
    .first<{ lang: string }>();
  if (!row) return signinError(c, "en", "link");
  // The fragment never reaches servers or Referer headers; the sign-in page POSTs it back.
  return c.redirect(`${langPath("/signin", asLang(row.lang))}#verify=${token}`, 302);
});

auth.post("/api/auth/email/verify", sameOrigin, async (c) => {
  const body = await readJson(c, TokenBody);
  if (body instanceof Response) return body;
  const row = await c.env.DB.prepare(
    "UPDATE login_tokens SET used = 1 WHERE token_hash = ?1 AND used = 0 AND expires_at > ?2 RETURNING email, next, lang",
  )
    .bind(await sha256(body.token), Date.now())
    .first<{ email: string; next: string; lang: string }>();
  if (!row) return fail(c, 400, "link_invalid", "This sign-in link has expired or was already used");
  const current = await session(c);
  const userId = await upsertUserForIdentity(
    c.env.DB,
    { provider: "email", providerId: row.email, email: row.email },
    current?.user.id,
  );
  await startSession(c, userId);
  return c.json({ ok: true, next: sanitizeNext(row.next), lang: asLang(row.lang) });
});

/* -------------------------------- passkeys -------------------------------- */

// The browser returns these as JSON; @simplewebauthn/server validates the details.
const WebAuthnResponse = z
  .object({
    id: z.string().min(1).max(1400),
    rawId: z.string().min(1).max(1400),
    type: z.literal("public-key"),
    response: z.record(z.unknown()),
  })
  .passthrough();

interface RegFlow {
  challenge: string;
  mode: "signup" | "add";
  userId: string;
  name?: string;
}

auth.post("/api/auth/passkey/register/options", sameOrigin, async (c) => {
  const body = await readJson(c, PasskeyRegisterOptionsBody);
  if (body instanceof Response) return body;
  if (!(await hit(c.env.DB, "passkey", clientIp(c), AUTH.passkeyPerIp))) {
    return fail(c, 429, "rate_limited", "Too many attempts. Try again later.");
  }
  const current = await session(c);
  const mode = current ? "add" : "signup";
  const userId = current?.user.id ?? randomId(16);
  const name = current?.user.name ?? (body.name || undefined);
  const userName = current?.user.email ?? name ?? "Trippick account";
  let exclude: { id: string; transports?: string[] }[] = [];
  if (current) {
    const { results } = await c.env.DB.prepare("SELECT credential_id, transports FROM passkeys WHERE user_id = ?1")
      .bind(userId)
      .all<{ credential_id: string; transports: string | null }>();
    exclude = results.map((r) => ({ id: r.credential_id, transports: r.transports ? JSON.parse(r.transports) : undefined }));
  }
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: selfUrl(c).hostname,
    userName,
    userDisplayName: name ?? userName,
    userID: new Uint8Array(new TextEncoder().encode(userId)),
    attestationType: "none",
    excludeCredentials: exclude,
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  const flow: RegFlow = { challenge: options.challenge, mode, userId, name };
  shortCookie(c, WEBAUTHN_COOKIE, await putChallenge(c.env.DB, "passkey-reg", flow), "/api/auth/passkey");
  return c.json(options);
});

auth.post("/api/auth/passkey/register/verify", sameOrigin, async (c) => {
  const body = await readJson(c, WebAuthnResponse);
  if (body instanceof Response) return body;
  const id = getCookie(c, WEBAUTHN_COOKIE) ?? "";
  deleteCookie(c, WEBAUTHN_COOKIE, { path: "/api/auth/passkey", secure: isHttps(c) });
  const flow = TOKEN_RE.test(id) ? await takeChallenge<RegFlow>(c.env.DB, "passkey-reg", id) : null;
  if (!flow) return fail(c, 400, "expired", "This attempt expired. Please try again.");
  let info;
  try {
    const v = await verifyRegistrationResponse({
      response: body as unknown as RegistrationResponseJSON,
      expectedChallenge: flow.challenge,
      expectedOrigin: expectedOrigins(c),
      expectedRPID: selfUrl(c).hostname,
      requireUserVerification: false,
    });
    if (!v.verified) throw new Error("not verified");
    info = v.registrationInfo;
  } catch {
    return fail(c, 400, "passkey_failed", "We couldn't verify this passkey. Please try again.");
  }
  const db = c.env.DB;
  const now = Date.now();
  if (flow.mode === "add") {
    const current = await session(c);
    if (current?.user.id !== flow.userId) return fail(c, 401, "signed_out", "Please sign in again");
  }
  const cred = info.credential;
  const stmts: D1PreparedStatement[] = [];
  if (flow.mode === "signup") {
    stmts.push(
      db
        .prepare(
          "INSERT INTO users (id, email, email_verified, name, avatar_url, created_at, last_seen_at) VALUES (?1, NULL, 0, ?2, NULL, ?3, ?3)",
        )
        .bind(flow.userId, flow.name ?? null, now),
    );
  }
  stmts.push(
    db
      .prepare("INSERT INTO passkeys (credential_id, user_id, public_key, counter, transports, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(cred.id, flow.userId, b64url(cred.publicKey), cred.counter, JSON.stringify(cred.transports ?? []), now),
    db
      .prepare("INSERT INTO identities (provider, provider_id, user_id, created_at) VALUES ('passkey', ?1, ?2, ?3)")
      .bind(cred.id, flow.userId, now),
  );
  try {
    await db.batch(stmts);
  } catch {
    return fail(c, 409, "passkey_exists", "This passkey is already registered");
  }
  if (flow.mode === "signup") await startSession(c, flow.userId);
  return c.json({ ok: true, mode: flow.mode }, 201);
});

auth.post("/api/auth/passkey/login/options", sameOrigin, async (c) => {
  if (!(await hit(c.env.DB, "passkey", clientIp(c), AUTH.passkeyPerIp))) {
    return fail(c, 429, "rate_limited", "Too many attempts. Try again later.");
  }
  const options = await generateAuthenticationOptions({ rpID: selfUrl(c).hostname, userVerification: "preferred" });
  const id = await putChallenge(c.env.DB, "passkey-auth", { challenge: options.challenge });
  shortCookie(c, WEBAUTHN_COOKIE, id, "/api/auth/passkey");
  return c.json(options);
});

auth.post("/api/auth/passkey/login/verify", sameOrigin, async (c) => {
  const body = await readJson(c, WebAuthnResponse);
  if (body instanceof Response) return body;
  const id = getCookie(c, WEBAUTHN_COOKIE) ?? "";
  deleteCookie(c, WEBAUTHN_COOKIE, { path: "/api/auth/passkey", secure: isHttps(c) });
  const flow = TOKEN_RE.test(id) ? await takeChallenge<{ challenge: string }>(c.env.DB, "passkey-auth", id) : null;
  if (!flow) return fail(c, 400, "expired", "This attempt expired. Please try again.");
  const db = c.env.DB;
  const pk = await db
    .prepare("SELECT credential_id, user_id, public_key, counter, transports FROM passkeys WHERE credential_id = ?1")
    .bind(body.id)
    .first<{ credential_id: string; user_id: string; public_key: string; counter: number; transports: string | null }>();
  if (!pk) return fail(c, 400, "passkey_unknown", "This passkey isn't linked to a Trippick account");
  let newCounter: number;
  try {
    const v = await verifyAuthenticationResponse({
      response: body as unknown as AuthenticationResponseJSON,
      expectedChallenge: flow.challenge,
      expectedOrigin: expectedOrigins(c),
      expectedRPID: selfUrl(c).hostname,
      credential: {
        id: pk.credential_id,
        publicKey: fromB64url(pk.public_key),
        counter: pk.counter,
        transports: pk.transports ? JSON.parse(pk.transports) : undefined,
      },
      requireUserVerification: false,
    });
    if (!v.verified) throw new Error("not verified");
    newCounter = v.authenticationInfo.newCounter;
  } catch {
    return fail(c, 400, "passkey_failed", "We couldn't verify this passkey. Please try again.");
  }
  await db
    .prepare("UPDATE passkeys SET counter = ?2, last_used_at = ?3 WHERE credential_id = ?1")
    .bind(pk.credential_id, newCounter, Date.now())
    .run();
  await startSession(c, pk.user_id);
  return c.json({ ok: true });
});

/* -------------------------------- account -------------------------------- */

auth.post("/api/auth/logout", sameOrigin, async (c) => {
  const token = getCookie(c, sessionCookieName(isHttps(c)));
  if (token && TOKEN_RE.test(token)) await deleteSession(c.env.DB, token);
  clearSessionCookies(c);
  return c.body(null, 204);
});

auth.get("/api/me", async (c) => {
  const s = await session(c);
  if (!s) {
    // Stale hint cookie (expired session) → clear it so the site stops asking.
    if (getCookie(c, HINT_COOKIE)) clearSessionCookies(c);
    return fail(c, 401, "signed_out", "Not signed in");
  }
  const db = c.env.DB;
  const [ids, keys] = await Promise.all([
    db.prepare("SELECT provider FROM identities WHERE user_id = ?1").bind(s.user.id).all<{ provider: string }>(),
    db
      .prepare("SELECT credential_id, created_at, last_used_at FROM passkeys WHERE user_id = ?1 ORDER BY created_at")
      .bind(s.user.id)
      .all<{ credential_id: string; created_at: number; last_used_at: number | null }>(),
  ]);
  const providers = new Set(ids.results.map((r) => r.provider));
  return c.json({
    user: publicUser(s.user),
    methods: { google: providers.has("google"), email: providers.has("email") },
    passkeys: keys.results.map((k) => ({
      id: k.credential_id,
      createdAt: new Date(k.created_at).toISOString(),
      lastUsedAt: k.last_used_at ? new Date(k.last_used_at).toISOString() : undefined,
    })),
  });
});

auth.get("/api/me/data/:key", async (c) => {
  const key = c.req.param("key") ?? "";
  if (!isDataKey(key)) return fail(c, 404, "not_found", "Unknown data key");
  const s = await session(c);
  if (!s) return fail(c, 401, "signed_out", "Not signed in");
  const row = await c.env.DB.prepare("SELECT json, updated_at FROM user_data WHERE user_id = ?1 AND key = ?2")
    .bind(s.user.id, key)
    .first<{ json: string; updated_at: number }>();
  return c.json({ data: row ? JSON.parse(row.json) : null, updatedAt: row ? new Date(row.updated_at).toISOString() : null });
});

auth.put("/api/me/data/:key", sameOrigin, async (c) => {
  const key = c.req.param("key") ?? "";
  if (!isDataKey(key)) return fail(c, 404, "not_found", "Unknown data key");
  const s = await session(c);
  if (!s) return fail(c, 401, "signed_out", "Not signed in");
  const data = await readJson(c, DATA_SCHEMAS[key] as ZodType<unknown, ZodTypeDef, unknown>);
  if (data instanceof Response) return data;
  const json = JSON.stringify(data);
  if (json.length > AUTH.dataBytes) return fail(c, 413, "too_large", "Too much data");
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO user_data (user_id, key, json, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (user_id, key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
  )
    .bind(s.user.id, key, json, now)
    .run();
  return c.json({ data, updatedAt: new Date(now).toISOString() });
});

auth.get("/api/me/polls", async (c) => {
  const s = await session(c);
  if (!s) return fail(c, 401, "signed_out", "Not signed in");
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.title, p.created_at, p.expires_at, (SELECT COUNT(*) FROM votes v WHERE v.poll_id = p.id) AS voters
     FROM polls p WHERE p.user_id = ?1 AND p.expires_at > ?2 ORDER BY p.created_at DESC LIMIT 50`,
  )
    .bind(s.user.id, Date.now())
    .all<{ id: string; title: string; created_at: number; expires_at: number; voters: number }>();
  return c.json({
    polls: results.map((p) => ({
      id: p.id,
      title: p.title,
      voters: p.voters,
      createdAt: new Date(p.created_at).toISOString(),
      expiresAt: new Date(p.expires_at).toISOString(),
    })),
  });
});

auth.post("/api/me/polls/claim", sameOrigin, async (c) => {
  const s = await session(c);
  if (!s) return fail(c, 401, "signed_out", "Not signed in");
  const body = await readJson(c, ClaimPollsBody);
  if (body instanceof Response) return body;
  const db = c.env.DB;
  const now = Date.now();
  // Only the creator (who holds the admin token) can claim; never steal a poll claimed by someone else.
  const stmts = await Promise.all(
    body.polls.map(async (p) =>
      db
        .prepare(
          "UPDATE polls SET user_id = ?1 WHERE id = ?2 AND admin_token_hash = ?3 AND expires_at > ?4 AND (user_id IS NULL OR user_id = ?1)",
        )
        .bind(s.user.id, p.id, await sha256(p.adminToken), now),
    ),
  );
  const res = await db.batch(stmts);
  return c.json({ claimed: res.reduce((n, r) => n + (r.meta.changes ?? 0), 0) });
});

auth.delete("/api/me/passkeys/:id", sameOrigin, async (c) => {
  const s = await session(c);
  if (!s) return fail(c, 401, "signed_out", "Not signed in");
  const credId = c.req.param("id") ?? "";
  const db = c.env.DB;
  const count = await db
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(provider = 'passkey' AND provider_id = ?2), 0) AS mine FROM identities WHERE user_id = ?1")
    .bind(s.user.id, credId)
    .first<{ n: number; mine: number }>();
  if (!count?.mine) return fail(c, 404, "not_found", "Passkey not found");
  if (count.n <= 1) return fail(c, 409, "last_method", "Add another sign-in method before removing your only passkey");
  await db.batch([
    db.prepare("DELETE FROM passkeys WHERE credential_id = ?1 AND user_id = ?2").bind(credId, s.user.id),
    db.prepare("DELETE FROM identities WHERE provider = 'passkey' AND provider_id = ?1 AND user_id = ?2").bind(credId, s.user.id),
  ]);
  return c.body(null, 204);
});

auth.delete("/api/me", sameOrigin, async (c) => {
  const s = await session(c);
  if (!s) return fail(c, 401, "signed_out", "Not signed in");
  await deleteUser(c.env.DB, s.user.id);
  clearSessionCookies(c);
  return c.body(null, 204);
});

/* -------------------------------- feedback -------------------------------- */

auth.post("/api/feedback", sameOrigin, async (c) => {
  const body = await readJson(c, FeedbackBody);
  if (body instanceof Response) return body;
  if (!(await hit(c.env.DB, "feedback", clientIp(c), AUTH.feedbackPerIp))) {
    return fail(c, 429, "rate_limited", "Thanks! You've sent a lot of feedback – please try again in an hour.");
  }
  const s = await session(c);
  await c.env.DB.prepare(
    "INSERT INTO feedback (id, kind, message, page, contact, user_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
  )
    .bind(randomId(12), body.kind, body.message, body.page ?? null, body.contact || null, s?.user.id ?? null, Date.now())
    .run();
  return c.json({ ok: true }, 201);
});
