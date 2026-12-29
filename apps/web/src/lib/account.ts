/**
 * Tiny client helpers for optional accounts (no dependencies – the header AccountButton imports this on
 * every page). Signed-out visitors never hit the API: the Worker sets a readable `tp_auth` hint cookie
 * (no secret) next to the HttpOnly session cookie, and we only call /api/me when it is present.
 * Every call is wrapped: network errors become {ok: false, code: "network"} – the site must keep working
 * when the API is down.
 */

/** API base URL; empty = same origin (production: one Worker serves site + /api). */
export const API_URL: string = import.meta.env.PUBLIC_API_URL ?? "";

export type Lang = "en" | "hi" | "ta";

export interface MeUser {
  id: string;
  name?: string;
  email?: string;
  avatarUrl?: string;
  createdAt: string;
}
export interface Me {
  user: MeUser;
  methods: { google: boolean; email: boolean };
  passkeys: { id: string; createdAt: string; lastUsedAt?: string }[];
}
export interface AuthConfig {
  google: boolean;
  email: boolean;
  passkey: boolean;
}

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; code: string; message: string };

/** fetch wrapper: JSON in/out, cookies included, 12 s timeout, never throws. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      credentials: "include",
      ...init,
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(12_000) : undefined,
    });
  } catch {
    return { ok: false, status: 0, code: "network", message: "API unreachable" };
  }
  if (res.status === 204) return { ok: true, status: 204, data: undefined as T };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, status: res.status, code: "network", message: "Unexpected response" };
  }
  if (res.ok) return { ok: true, status: res.status, data: body as T };
  const err = (body as { error?: { code?: string; message?: string } })?.error;
  return { ok: false, status: res.status, code: err?.code ?? "generic", message: err?.message ?? "" };
}

export const postJson = <T>(path: string, body: unknown = {}) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

/* --------------------------- signed-in state --------------------------- */

const ME_KEY = "tp.me";
/** Fired on window when the user signs in or out (detail: Me | null). */
export const AUTH_EVENT = "tp:auth";
const ME_TTL_MS = 10 * 60 * 1000;

/** Value of the `tp_auth` hint cookie, or null when signed out. */
export function authHint(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)tp_auth=([0-9a-f]{6,64})/);
  return m ? m[1]! : null;
}

function readCache(hint: string): Me | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(ME_KEY) ?? "null") as { hint: string; at: number; me: Me } | null;
    return c && c.hint === hint && Date.now() - c.at < ME_TTL_MS ? c.me : null;
  } catch {
    return null;
  }
}
function writeCache(hint: string | null, me: Me | null) {
  try {
    if (hint && me) sessionStorage.setItem(ME_KEY, JSON.stringify({ hint, at: Date.now(), me }));
    else sessionStorage.removeItem(ME_KEY);
  } catch {
    /* private mode */
  }
}

/** Cached user for instant rendering (no request). */
export function cachedMe(): Me | null {
  const hint = authHint();
  return hint ? readCache(hint) : null;
}

/**
 * Current user. No hint cookie → null without a request. Uses the sessionStorage cache unless `fresh`.
 * Returns "offline" when signed in but the API can't be reached (callers keep the cached view).
 */
export async function getMe(fresh = false): Promise<Me | null | "offline"> {
  const hint = authHint();
  if (!hint) {
    writeCache(null, null);
    return null;
  }
  if (!fresh) {
    const c = readCache(hint);
    if (c) return c;
  }
  const r = await api<Me>("/api/me");
  if (r.ok) {
    writeCache(authHint() ?? hint, r.data);
    return r.data;
  }
  if (r.status === 401) {
    writeCache(null, null);
    return null;
  }
  return "offline";
}

/** Forget cached account state (after sign-in/out). */
export function clearMeCache() {
  writeCache(null, null);
  try {
    sessionStorage.removeItem("tp.synced");
  } catch {
    /* ignore */
  }
}

export function announce(me: Me | null) {
  try {
    window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: me }));
  } catch {
    /* SSR */
  }
}

/** Sign out on the server and locally. Local saved trips stay on the device. */
export async function signOut(): Promise<boolean> {
  const r = await postJson<undefined>("/api/auth/logout");
  clearMeCache();
  try {
    localStorage.removeItem("kc.savedRemoved");
  } catch {
    /* ignore */
  }
  announce(null);
  return r.ok;
}

/** Display initial for avatars. */
export const initial = (u: MeUser | undefined) => (u?.name || u?.email || "T").trim().charAt(0).toUpperCase() || "T";

/** Same-site relative path only (mirror of the Worker's sanitizeNext). */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || next.length > 300 || !next.startsWith("/") || next.startsWith("//") || /[\\\s]/.test(next)) return fallback;
  if (/^\/api(\/|$|\?)/.test(next)) return fallback;
  return next;
}

/** Language-prefixed path: langHref("/signin", "hi") → "/hi/signin". */
export const langHref = (path: string, lang: Lang) => (lang === "en" ? path : `/${lang}${path === "/" ? "" : path}`);

/** Translator over a pre-picked string dict ({param} placeholders). */
export function makeT(dict: Record<string, string>) {
  return (key: string, params?: Record<string, string | number>) => {
    const s = dict[key] ?? key;
    return params ? s.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`)) : s;
  };
}
export type T = ReturnType<typeof makeT>;
