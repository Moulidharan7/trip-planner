import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH, DAY_MS, sha256 } from "../src/auth/core";
import { authCleanup, createSession, readSession } from "../src/auth/store";
import { ORIGIN, client, fakeJwt, makeEnv, setCookies } from "./helpers/worker";

const SESSION = "__Host-tp_session";

/** Outbound fetch double: records calls, answers Brevo and Google token requests. */
function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return handler(url, init);
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("GET /api/auth/config", () => {
  it("only passkeys without Google/Brevo config", async () => {
    const res = await client(makeEnv()).get("/api/auth/config");
    expect(res.body).toEqual({ google: false, email: false, passkey: true });
  });
  it("all methods when configured", async () => {
    const env = makeEnv({ GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "test-secret", BREVO_API_KEY: "test-key", EMAIL_FROM: "a@b.co" });
    expect((await client(env).get("/api/auth/config")).body).toEqual({ google: true, email: true, passkey: true });
  });
});

describe("sessions (store)", () => {
  it("create → read → expire; stores only the hash", async () => {
    const env = makeEnv();
    env.DB.rows("INSERT INTO users (id, created_at, last_seen_at) VALUES ('u1', 0, 0)");
    const t0 = Date.UTC(2027, 0, 1);
    const { token } = await createSession(env.DB, "u1", "Chrome on Android", t0);
    const rows = env.DB.rows<{ token_hash: string }>("SELECT token_hash FROM sessions");
    expect(rows[0]!.token_hash).toBe(await sha256(token));
    expect(JSON.stringify(rows)).not.toContain(token);
    expect((await readSession(env.DB, token, t0 + 1000))?.user.id).toBe("u1");
    expect(await readSession(env.DB, "wrong-token-wrong-token", t0)).toBeNull();
    expect(await readSession(env.DB, token, t0 + AUTH.sessionDays * DAY_MS + 1)).toBeNull();
  });

  it("sliding refresh at most once a day", async () => {
    const env = makeEnv();
    env.DB.rows("INSERT INTO users (id, created_at, last_seen_at) VALUES ('u1', 0, 0)");
    const t0 = Date.UTC(2027, 0, 1);
    const { token, expiresAt } = await createSession(env.DB, "u1", "x", t0);
    expect((await readSession(env.DB, token, t0 + 3600_000))?.refreshed).toBe(false);
    const later = await readSession(env.DB, token, t0 + 2 * DAY_MS);
    expect(later?.refreshed).toBe(true);
    expect(later!.expiresAt).toBe(expiresAt + 2 * DAY_MS);
  });

  it("cleanup removes expired sessions, links and challenges", async () => {
    const env = makeEnv();
    env.DB.rows("INSERT INTO users (id, created_at, last_seen_at) VALUES ('u1', 0, 0)");
    await createSession(env.DB, "u1", "x", 0);
    env.DB.rows("INSERT INTO login_tokens (token_hash, email, next, lang, expires_at) VALUES ('h', 'a@b.co', '/', 'en', 1)");
    const r = await authCleanup(env.DB, Date.now());
    expect(r).toMatchObject({ sessions: 1, loginTokens: 1 });
  });
});

describe("email magic link", () => {
  const cfg = { BREVO_API_KEY: "test-brevo-key", EMAIL_FROM: "hello@trippick.test", EMAIL_FROM_NAME: "Trippick" };
  let calls: { url: string; init: RequestInit }[];
  beforeEach(() => {
    calls = stubFetch(() => new Response(JSON.stringify({ messageId: "m1" }), { status: 201 }));
  });
  const linkFrom = (i = 0) => {
    const body = JSON.parse(String(calls[i]!.init.body));
    return { body, token: String(body.textContent).match(/token=([A-Za-z0-9_-]+)/)![1]! };
  };

  it("503 when not configured", async () => {
    const res = await client(makeEnv()).post("/api/auth/email/start", { email: "a@b.co" });
    expect(res.status).toBe(503);
  });

  it("sends a localised link via Brevo, then the link signs in exactly once", async () => {
    const env = makeEnv(cfg);
    const a = client(env);
    const start = await a.post("/api/auth/email/start", { email: "Asha@Example.com", next: "/hi/saved", lang: "hi" });
    expect(start.status).toBe(200);
    expect(start.body).toEqual({ ok: true });
    expect(calls[0]!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((calls[0]!.init.headers as Record<string, string>)["api-key"]).toBe("test-brevo-key");
    const { body, token } = linkFrom();
    expect(body.to).toEqual([{ email: "asha@example.com" }]);
    expect(body.subject).toContain("साइन-इन");
    // only the hash is stored
    expect(JSON.stringify(env.DB.rows("SELECT * FROM login_tokens"))).not.toContain(token);

    // GET (what an email scanner would do) does not use the token up – it hands it to the page in the fragment
    const b = client(env);
    const get = await b.get(`/api/auth/email/verify?token=${token}`);
    expect(get.status).toBe(302);
    expect(get.location).toBe(`/hi/signin#verify=${token}`);
    expect((await b.get(`/api/auth/email/verify?token=${token}`)).status).toBe(302);

    const verify = await b.post("/api/auth/email/verify", { token });
    expect(verify.status).toBe(200);
    expect(verify.body).toEqual({ ok: true, next: "/hi/saved", lang: "hi" });
    expect(b.jar.get(SESSION)).toBeTruthy();
    expect(b.jar.get("tp_auth")).toMatch(/^[0-9a-f]{12}$/);
    const me = await b.get("/api/me");
    expect(me.body.user.email).toBe("asha@example.com");
    expect(me.body.methods).toEqual({ google: false, email: true });

    // single use
    const again = await client(env).post("/api/auth/email/verify", { token });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe("link_invalid");
    expect((await client(env).get(`/api/auth/email/verify?token=${token}`)).location).toBe("/signin?error=link");
  });

  it("expired links fail", async () => {
    const env = makeEnv(cfg);
    await client(env).post("/api/auth/email/start", { email: "a@b.co" });
    const { token } = linkFrom();
    env.DB.rows("UPDATE login_tokens SET expires_at = 1");
    expect((await client(env).post("/api/auth/email/verify", { token })).status).toBe(400);
  });

  it("same answer for every address, and rate-limited per address", async () => {
    const env = makeEnv(cfg);
    for (let i = 0; i < AUTH.emailPerAddress; i++) {
      expect((await client(env).post("/api/auth/email/start", { email: "x@y.co" })).body).toEqual({ ok: true });
    }
    const limited = await client(env).post("/api/auth/email/start", { email: "x@y.co" });
    expect(limited.status).toBe(429);
  });

  it("reports a Brevo failure without leaking details", async () => {
    stubFetch(() => new Response("{}", { status: 401 }));
    const res = await client(makeEnv(cfg)).post("/api/auth/email/start", { email: "a@b.co" });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("send_failed");
  });

  it("rejects cross-site requests and bad emails", async () => {
    const env = makeEnv(cfg);
    const evil = await client(env, { origin: "https://evil.example" }).post("/api/auth/email/start", { email: "a@b.co" });
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe("bad_origin");
    expect((await client(env).post("/api/auth/email/start", { email: "nope" })).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("next is sanitised (no open redirect)", async () => {
    const env = makeEnv(cfg);
    await client(env).post("/api/auth/email/start", { email: "a@b.co", next: "https://evil.example/" });
    const { token } = linkFrom();
    expect((await client(env).post("/api/auth/email/verify", { token })).body.next).toBe("/");
  });
});

describe("Google sign-in", () => {
  const cfg = { GOOGLE_CLIENT_ID: "cid.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "test-google-secret" };
  const claims = (patch: Record<string, unknown> = {}) => ({
    iss: "https://accounts.google.com",
    aud: cfg.GOOGLE_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 600,
    sub: "g-123",
    email: "asha@example.com",
    email_verified: true,
    name: "Asha",
    picture: "https://lh3.googleusercontent.com/a/x",
    ...patch,
  });

  async function begin(env: ReturnType<typeof makeEnv>, next = "/d/ooty") {
    const a = client(env);
    const start = await a.get(`/api/auth/google/start?next=${encodeURIComponent(next)}&lang=ta`);
    expect(start.status).toBe(302);
    const url = new URL(start.location!);
    return { a, url, state: url.searchParams.get("state")! };
  }

  it("redirects to Google with PKCE + state, callback creates a session", async () => {
    const env = makeEnv(cfg);
    const { a, url, state } = await begin(env);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(a.jar.get("tp_oauth")).toBe(state);

    const calls = stubFetch(() => new Response(JSON.stringify({ id_token: fakeJwt(claims()) }), { status: 200 }));
    const cb = await a.get(`/api/auth/google/callback?code=auth-code&state=${state}`);
    expect(cb.status).toBe(302);
    expect(cb.location).toBe("/d/ooty");
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
    const form = new URLSearchParams(String(calls[0]!.init.body));
    expect(form.get("code")).toBe("auth-code");
    expect(form.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(form.get("client_secret")).toBe("test-google-secret");
    expect(a.jar.has("tp_oauth")).toBe(false);

    const me = await a.get("/api/me");
    expect(me.body.user).toMatchObject({ name: "Asha", email: "asha@example.com", avatarUrl: "https://lh3.googleusercontent.com/a/x" });
    expect(me.body.methods.google).toBe(true);

    // the state cannot be replayed
    const replay = await a.get(`/api/auth/google/callback?code=auth-code&state=${state}`);
    expect(replay.location).toContain("error=");
  });

  it("rejects a callback without the browser's state cookie (login CSRF)", async () => {
    const env = makeEnv(cfg);
    const { state } = await begin(env);
    const calls = stubFetch(() => new Response(JSON.stringify({ id_token: fakeJwt(claims()) })));
    const other = client(env);
    const cb = await other.get(`/api/auth/google/callback?code=c&state=${state}`);
    expect(cb.location).toBe("/signin?error=google");
    expect(calls).toHaveLength(0);
    expect(other.jar.has(SESSION)).toBe(false);
  });

  it.each([
    ["wrong audience", { aud: "someone-else" }],
    ["unverified email", { email_verified: false }],
    ["expired", { exp: 1 }],
  ])("rejects %s", async (_, patch) => {
    const env = makeEnv(cfg);
    const { a, state } = await begin(env);
    stubFetch(() => new Response(JSON.stringify({ id_token: fakeJwt(claims(patch)) })));
    const cb = await a.get(`/api/auth/google/callback?code=c&state=${state}`);
    expect(cb.location).toBe("/ta/signin?error=google&next=%2Fd%2Footy");
    expect(a.jar.has(SESSION)).toBe(false);
  });

  it("user cancelled at Google", async () => {
    const env = makeEnv(cfg);
    const { a, state } = await begin(env, "/");
    const cb = await a.get(`/api/auth/google/callback?error=access_denied&state=${state}`);
    expect(cb.location).toBe("/ta/signin?error=cancelled");
  });

  it("links Google to an existing magic-link account with the same verified email", async () => {
    const env = makeEnv({ ...cfg, BREVO_API_KEY: "k", EMAIL_FROM: "a@b.co" });
    const calls = stubFetch(() => new Response("{}", { status: 201 }));
    const e = client(env);
    await e.post("/api/auth/email/start", { email: "asha@example.com" });
    const token = String(JSON.parse(String(calls[0]!.init.body)).textContent).match(/token=([\w-]+)/)![1]!;
    await e.post("/api/auth/email/verify", { token });
    const emailUser = (await e.get("/api/me")).body.user.id;

    const { a, state } = await begin(env);
    stubFetch(() => new Response(JSON.stringify({ id_token: fakeJwt(claims()) })));
    await a.get(`/api/auth/google/callback?code=c&state=${state}`);
    const me = (await a.get("/api/me")).body;
    expect(me.user.id).toBe(emailUser);
    expect(me.methods).toEqual({ google: true, email: true });
    expect(env.DB.rows("SELECT * FROM users")).toHaveLength(1);
  });

  it("start without config goes back to the sign-in page", async () => {
    const res = await client(makeEnv()).get("/api/auth/google/start");
    expect(res.location).toBe("/signin?error=unavailable");
  });
});

describe("passkey routes (ceremonies are covered by the Playwright virtual-authenticator check)", () => {
  it("registration options: challenge, RP and a challenge cookie", async () => {
    const env = makeEnv();
    const a = client(env);
    const res = await a.post("/api/auth/passkey/register/options", { name: "Asha" });
    expect(res.status).toBe(200);
    expect(res.body.rp).toEqual({ name: "Trippick", id: "trippick.test" });
    expect(res.body.user.name).toBe("Asha");
    expect(res.body.challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(res.body.authenticatorSelection).toMatchObject({ residentKey: "required" });
    expect(a.jar.get("tp_wa")).toBeTruthy();
    expect(env.DB.rows("SELECT * FROM users")).toHaveLength(0); // user created only after verification
  });

  const fakeCred = { id: "abc", rawId: "abc", type: "public-key", response: { clientDataJSON: "e30", attestationObject: "AA" } };

  it("verify without a challenge cookie → expired", async () => {
    const res = await client(makeEnv()).post("/api/auth/passkey/register/verify", fakeCred);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("expired");
  });

  it("verify with a bogus response → passkey_failed, and the challenge is single-use", async () => {
    const a = client(makeEnv());
    await a.post("/api/auth/passkey/register/options", {});
    const cookie = a.jar.get("tp_wa")!;
    const res = await a.post("/api/auth/passkey/register/verify", fakeCred);
    expect(res.body.error.code).toBe("passkey_failed");
    a.jar.set("tp_wa", cookie);
    expect((await a.post("/api/auth/passkey/register/verify", fakeCred)).body.error.code).toBe("expired");
  });

  it("login with an unknown credential", async () => {
    const a = client(makeEnv());
    const opts = await a.post("/api/auth/passkey/login/options");
    expect(opts.body.rpId).toBe("trippick.test");
    const res = await a.post("/api/auth/passkey/login/verify", { ...fakeCred, response: { clientDataJSON: "e30", authenticatorData: "AA", signature: "AA" } });
    expect(res.body.error.code).toBe("passkey_unknown");
  });

  it("rejects malformed bodies and cross-site calls", async () => {
    const env = makeEnv();
    expect((await client(env).post("/api/auth/passkey/login/verify", { id: 1 })).status).toBe(400);
    expect((await client(env, { origin: "https://evil.example" }).post("/api/auth/passkey/login/options")).status).toBe(403);
  });
});

/** Signed-in client via the email flow (fast path for account tests). */
async function signedIn(env: ReturnType<typeof makeEnv>, email = "asha@example.com") {
  const calls = stubFetch(() => new Response("{}", { status: 201 }));
  const a = client(env);
  await a.post("/api/auth/email/start", { email });
  const token = String(JSON.parse(String(calls.at(-1)!.init.body)).textContent).match(/token=([\w-]+)/)![1]!;
  await a.post("/api/auth/email/verify", { token });
  vi.unstubAllGlobals();
  return a;
}
const mailEnv = () => makeEnv({ BREVO_API_KEY: "k", EMAIL_FROM: "hello@trippick.test" });

describe("account", () => {
  it("/api/me is 401 when signed out and clears a stale hint cookie", async () => {
    const a = client(makeEnv());
    a.jar.set("tp_auth", "abcdefabcdef");
    const res = await a.get("/api/me");
    expect(res.status).toBe(401);
    expect(a.jar.has("tp_auth")).toBe(false);
  });

  it("session cookie flags", async () => {
    const env = mailEnv();
    const calls = stubFetch(() => new Response("{}", { status: 201 }));
    const a = client(env);
    await a.post("/api/auth/email/start", { email: "a@b.co" });
    const token = String(JSON.parse(String(calls[0]!.init.body)).textContent).match(/token=([\w-]+)/)![1]!;
    const res = await a.post("/api/auth/email/verify", { token });
    const cookies = setCookies(res.headers);
    const session = cookies.find((c) => c.startsWith(`${SESSION}=`))!;
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/Secure/);
    expect(session).toMatch(/SameSite=Lax/);
    expect(session).toMatch(/Path=\//);
    expect(session).toMatch(/Max-Age=2592000/);
    expect(cookies.find((c) => c.startsWith("tp_auth="))).not.toMatch(/HttpOnly/);
  });

  it("logout deletes the session server-side", async () => {
    const env = mailEnv();
    const a = await signedIn(env);
    const token = a.jar.get(SESSION)!;
    expect((await a.post("/api/auth/logout")).status).toBe(204);
    expect(a.jar.has(SESSION)).toBe(false);
    expect(env.DB.rows("SELECT * FROM sessions")).toHaveLength(0);
    const stolen = client(env);
    stolen.jar.set(SESSION, token);
    expect((await stolen.get("/api/me")).status).toBe(401);
  });

  it("data PUT/GET with validation", async () => {
    const env = mailEnv();
    const a = await signedIn(env);
    const trip = { id: "ooty", name: "Ooty", state: "Tamil Nadu", url: "/d/ooty?c=chennai", savedAt: 1 };
    expect((await a.get("/api/me/data/saved")).body).toEqual({ data: null, updatedAt: null });
    const put = await a.put("/api/me/data/saved", { items: [trip], removed: { coorg: 5 } });
    expect(put.status).toBe(200);
    expect((await a.get("/api/me/data/saved")).body.data).toEqual({ items: [trip], removed: { coorg: 5 } });
    expect((await a.put("/api/me/data/saved", { items: [{ ...trip, url: "https://evil.example" }] })).status).toBe(400);
    expect((await a.put("/api/me/data/prefs", { city: "chennai", lang: "ta" })).status).toBe(200);
    expect((await a.put("/api/me/data/other", {})).status).toBe(404);
    expect((await client(env).put("/api/me/data/saved", { items: [] })).status).toBe(401);
    expect((await a.put("/api/me/data/saved", { items: [] }, { Origin: "https://evil.example" })).status).toBe(403);
    const huge = { items: [], removed: {}, pad: "x".repeat(70 * 1024) };
    expect((await a.put("/api/me/data/saved", huge)).status).toBe(413);
  });

  it("claims polls with the admin token and lists them", async () => {
    const env = mailEnv();
    const a = await signedIn(env);
    const created = await a.post("/api/polls", { title: "Jan trip", creatorName: "Asha", options: ["coorg", "ooty"] });
    expect(created.status).toBe(201);
    const { id, adminToken } = created.body;
    expect((await a.post("/api/me/polls/claim", { polls: [{ id, adminToken: "x".repeat(32) }] })).body.claimed).toBe(0);
    expect((await a.post("/api/me/polls/claim", { polls: [{ id, adminToken }] })).body.claimed).toBe(1);
    const mine = await a.get("/api/me/polls");
    expect(mine.body.polls).toEqual([expect.objectContaining({ id, title: "Jan trip", voters: 0 })]);
    // someone else cannot take it over even with the token
    const b = await signedIn(env, "other@example.com");
    expect((await b.post("/api/me/polls/claim", { polls: [{ id, adminToken }] })).body.claimed).toBe(0);
  });

  it("delete account removes everything; polls survive without user_id", async () => {
    const env = mailEnv();
    const a = await signedIn(env);
    await a.put("/api/me/data/saved", { items: [] });
    const { id, adminToken } = (await a.post("/api/polls", { title: "T", creatorName: "A", options: ["coorg", "ooty"] })).body;
    await a.post("/api/me/polls/claim", { polls: [{ id, adminToken }] });
    await a.post("/api/feedback", { kind: "idea", message: "Add Goa" });
    env.DB.rows("INSERT INTO passkeys (credential_id, user_id, public_key, created_at) SELECT 'cred1', id, 'pk', 0 FROM users");

    expect((await a.del("/api/me")).status).toBe(204);
    for (const t of ["users", "identities", "passkeys", "sessions", "user_data"]) {
      expect(env.DB.rows(`SELECT * FROM ${t}`), t).toHaveLength(0);
    }
    expect(env.DB.rows("SELECT user_id FROM polls")).toEqual([{ user_id: null }]);
    expect(env.DB.rows("SELECT user_id FROM feedback")).toEqual([{ user_id: null }]);
    expect(a.jar.has(SESSION)).toBe(false);
    expect((await a.get("/api/me")).status).toBe(401);
  });

  it("cannot remove the only sign-in method", async () => {
    const env = makeEnv();
    env.DB.rows("INSERT INTO users (id, created_at, last_seen_at) VALUES ('u1', 0, 0)");
    env.DB.rows("INSERT INTO passkeys (credential_id, user_id, public_key, created_at) VALUES ('cred1', 'u1', 'pk', 0)");
    env.DB.rows("INSERT INTO identities (provider, provider_id, user_id, created_at) VALUES ('passkey', 'cred1', 'u1', 0)");
    const { token } = await createSession(env.DB, "u1", "x");
    const a = client(env);
    a.jar.set(SESSION, token);
    expect((await a.del("/api/me/passkeys/cred1")).body.error.code).toBe("last_method");
    env.DB.rows("INSERT INTO identities (provider, provider_id, user_id, created_at) VALUES ('email', 'a@b.co', 'u1', 0)");
    expect((await a.del("/api/me/passkeys/cred1")).status).toBe(204);
    expect(env.DB.rows("SELECT * FROM passkeys")).toHaveLength(0);
  });
});

describe("POST /api/feedback", () => {
  it("stores feedback (no account needed) and links the user when signed in", async () => {
    const env = mailEnv();
    const res = await client(env).post("/api/feedback", { kind: "data", message: "Ooty: road closed", page: "/d/ooty" });
    expect(res.status).toBe(201);
    const a = await signedIn(env);
    await a.post("/api/feedback", { kind: "bug", message: "Map is blank", contact: "asha@example.com" });
    const rows = env.DB.rows<{ kind: string; page: string | null; user_id: string | null }>(
      "SELECT kind, page, user_id FROM feedback ORDER BY created_at",
    );
    expect(rows[0]).toMatchObject({ kind: "data", page: "/d/ooty", user_id: null });
    expect(rows[1]!.user_id).toBeTruthy();
  });

  it("validates, checks origin and rate-limits", async () => {
    const env = makeEnv();
    const a = client(env, { ip: "203.0.113.9" });
    expect((await a.post("/api/feedback", { kind: "spam", message: "hi there" })).status).toBe(400);
    expect((await a.post("/api/feedback", { kind: "bug", message: "x" })).status).toBe(400);
    expect((await client(env, { origin: "https://evil.example" }).post("/api/feedback", { kind: "bug", message: "hello" })).status).toBe(403);
    for (let i = 0; i < AUTH.feedbackPerIp; i++) await a.post("/api/feedback", { kind: "idea", message: `idea ${i}` });
    expect((await a.post("/api/feedback", { kind: "idea", message: "one more" })).status).toBe(429);
  });
});

describe("vote API still works next to auth", () => {
  it("unknown API routes 404, static assets fall through", async () => {
    const env = makeEnv();
    expect((await client(env).get("/api/nope")).status).toBe(404);
    expect((await client(env).get("/api/health")).body.ok).toBe(true);
    expect((await client(env).get("/signin")).body).toContain("asset");
  });
});
