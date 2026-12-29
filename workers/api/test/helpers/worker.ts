/**
 * Helpers to drive the real Worker (src/index.ts) in tests: env with the D1 double, a cookie-keeping
 * client, and an unsigned id_token builder for the mocked Google token endpoint.
 */
import worker, { type Env } from "../../src/index";
import { b64url } from "../../src/auth/core";
import { createTestD1, type TestD1 } from "./d1";

export const ORIGIN = "https://trippick.test";

/** Unsigned test JWT (the Worker only reads claims of tokens it received from Google over TLS). */
export function fakeJwt(payload: Record<string, unknown>): string {
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  return `${enc({ alg: "RS256", typ: "JWT" })}.${enc(payload)}.sig`;
}

/** Set-Cookie lines (Node's Headers has getSetCookie; workers-types doesn't declare it). */
export const setCookies = (h: Headers): string[] => (h as unknown as { getSetCookie(): string[] }).getSetCookie();

export function makeEnv(extra: Partial<Env> = {}): Env & { DB: TestD1 } {
  return {
    DB: createTestD1(),
    ASSETS: { fetch: async () => new Response("<html>asset</html>", { headers: { "Content-Type": "text/html" } }) } as unknown as Fetcher,
    ALLOWED_ORIGINS: "http://localhost:4321",
    ...extra,
  } as Env & { DB: TestD1 };
}

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;

export interface Res {
  status: number;
  headers: Headers;
  body: any;
  location: string | null;
}

/** A browser-ish client: same-origin Origin header on writes, cookie jar, JSON in/out. */
export function client(env: Env, opts: { ip?: string; origin?: string } = {}) {
  const jar = new Map<string, string>();
  const ip = opts.ip ?? `198.51.100.${Math.floor(Math.random() * 250)}`;
  async function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
    const h: Record<string, string> = { "CF-Connecting-IP": ip, ...headers };
    if (method !== "GET" && !("Origin" in headers)) h.Origin = opts.origin ?? ORIGIN;
    if (body !== undefined) h["Content-Type"] = "application/json";
    if (jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await worker.fetch!(
      new Request(ORIGIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" }) as any,
      env,
      ctx,
    );
    for (const c of setCookies(res.headers)) {
      const [pair, ...attrs] = c.split(";");
      const [name, ...rest] = pair!.split("=");
      const value = rest.join("=");
      const expired = attrs.some((a) => /max-age=0\b/i.test(a.trim()) || /expires=Thu, 01 Jan 1970/i.test(a.trim()));
      if (expired || value === "") jar.delete(name!.trim());
      else jar.set(name!.trim(), value);
    }
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* html / empty */
    }
    return { status: res.status, headers: res.headers, body: parsed, location: res.headers.get("Location") };
  }
  return {
    jar,
    get: (p: string, h?: Record<string, string>) => req("GET", p, undefined, h),
    post: (p: string, b?: unknown, h?: Record<string, string>) => req("POST", p, b ?? {}, h),
    put: (p: string, b: unknown, h?: Record<string, string>) => req("PUT", p, b, h),
    del: (p: string, h?: Record<string, string>) => req("DELETE", p, undefined, h),
  };
}
