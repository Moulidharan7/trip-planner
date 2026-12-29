/**
 * Pure helpers for optional accounts (no D1, no Hono): tokens, PKCE, `next` sanitising, origin checks,
 * Google id_token claim checks, request/data validation and magic-link email text.
 * Unit-tested in test/auth-core.test.ts.
 */
import { z } from "zod";
import { cleanText, sha256 } from "../logic";

export { sha256 };

/* ------------------------------- limits ------------------------------- */

export const AUTH = {
  sessionDays: 30,
  /** Refresh the session expiry at most once a day (avoids a D1 write per request). */
  sessionRefreshMs: 24 * 60 * 60 * 1000,
  magicLinkMinutes: 15,
  challengeMinutes: 10,
  dataBytes: 64 * 1024,
  maxSaved: 200,
  maxRemoved: 500,
  feedbackChars: 2000,
  /** Per hour. */
  emailPerIp: 10,
  emailPerAddress: 4,
  passkeyPerIp: 60,
  googlePerIp: 30,
  feedbackPerIp: 6,
} as const;

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

/* ------------------------------- tokens ------------------------------- */

/** base64url without padding. */
export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decode base64url (with or without padding). Throws on invalid input. */
export function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

/** Random URL-safe token (default 32 bytes ≈ 256 bits). Only its SHA-256 is ever stored. */
export const newToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

/** Token shape check before touching the DB (base64url, 20–100 chars). */
export const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;

/** PKCE (RFC 7636): S256 code challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

/** Constant-time string comparison (for state/cookie values). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------ redirects ------------------------------ */

/**
 * Only same-site relative paths are allowed as `next` (no open redirect): must start with a single "/",
 * no "//", no backslashes or control characters, not an API route. Anything else → "/".
 */
export function sanitizeNext(next: string | null | undefined): string {
  if (!next || next.length > 300) return "/";
  // eslint-disable-next-line no-control-regex
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(next)) return "/";
  try {
    const base = "https://trippick.invalid";
    const u = new URL(next, base);
    if (u.origin !== base) return "/";
    if (u.pathname === "/api" || u.pathname.startsWith("/api/")) return "/";
    return u.pathname + u.search + u.hash;
  } catch {
    return "/";
  }
}

/** Strict check (no normalising) that a stored link is a same-site relative path. */
export function isSitePath(s: string): boolean {
  // eslint-disable-next-line no-control-regex
  return s.startsWith("/") && !s.startsWith("//") && !/[\\\s\u0000-\u001f\u007f]/.test(s) && !/^\/api(\/|$|\?)/.test(s);
}

export type Lang = "en" | "hi" | "ta";
export const asLang = (v: unknown): Lang => (v === "hi" || v === "ta" ? v : "en");
/** Language-prefixed site path: langPath("/signin", "hi") → "/hi/signin". */
export const langPath = (path: string, lang: Lang) => (lang === "en" ? path : `/${lang}${path === "/" ? "" : path}`);

/* ------------------------------- origins ------------------------------- */

/**
 * CSRF guard for state-changing requests: the Origin header must be this site's own origin or one of
 * ALLOWED_ORIGINS. Without an Origin header we accept only `Sec-Fetch-Site: same-origin`.
 */
export function originAllowed(
  origin: string | undefined,
  requestUrl: string,
  allowed: string[],
  secFetchSite?: string,
): boolean {
  const self = new URL(requestUrl).origin;
  if (!origin || origin === "null") return !origin && secFetchSite === "same-origin";
  return origin === self || allowed.includes(origin);
}

/* -------------------------------- Google -------------------------------- */

export interface GoogleClaims {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

/** Decode a JWT payload without verifying the signature (only for tokens received directly from Google over TLS). */
export function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const json = JSON.parse(new TextDecoder().decode(fromB64url(part)));
    return json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Check the id_token claims we rely on: issuer, audience = our client id, not expired, verified email.
 * The token comes straight from Google's token endpoint over TLS (server-to-server), so per OpenID Connect
 * Core §3.1.3.7 the TLS server validation may replace signature validation.
 */
export function checkGoogleClaims(
  payload: Record<string, unknown> | null,
  clientId: string,
  now = Date.now(),
): GoogleClaims | null {
  if (!payload) return null;
  const { iss, aud, exp, sub, email, email_verified, name, picture } = payload;
  if (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") return null;
  const auds = Array.isArray(aud) ? aud : [aud];
  if (!auds.includes(clientId)) return null;
  if (typeof exp !== "number" || exp * 1000 <= now) return null;
  if (typeof sub !== "string" || !sub) return null;
  if (typeof email !== "string" || !email.includes("@")) return null;
  if (email_verified !== true && email_verified !== "true") return null;
  return {
    sub,
    email: email.toLowerCase(),
    name: typeof name === "string" ? cleanText(name).slice(0, 80) || undefined : undefined,
    picture: typeof picture === "string" && picture.startsWith("https://") && picture.length < 500 ? picture : undefined,
  };
}

/* ------------------------------ validation ------------------------------ */

export const Email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i, "is not a valid email address");

export const EmailStartBody = z
  .object({ email: Email, next: z.string().max(300).optional(), lang: z.enum(["en", "hi", "ta"]).optional() })
  .strict();

export const TokenBody = z.object({ token: z.string().regex(TOKEN_RE, "invalid token") }).strict();

/** Relative site path, e.g. "/hi/d/ooty?c=chennai". */
const SitePath = z
  .string()
  .max(500)
  .refine(isSitePath, "must be a site path");

const ShortText = (max: number) =>
  z
    .string()
    .transform(cleanText)
    .pipe(z.string().max(max));

/** One saved trip – mirrors SavedTrip in apps/web/src/lib/saved.ts. Unknown fields are dropped. */
export const SavedTripSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,80}$/),
  name: ShortText(120),
  state: ShortText(80),
  url: SitePath,
  summary: ShortText(200).optional(),
  photo: z.string().url().startsWith("https://").max(600).optional(),
  savedAt: z.number().int().nonnegative(),
});

/** "saved": trips + tombstones (id → removedAt ms) so removals sync across devices. */
export const SavedData = z.object({
  items: z.array(SavedTripSchema).max(AUTH.maxSaved),
  removed: z
    .record(z.string().regex(/^[a-z0-9-]{1,80}$/), z.number().int().nonnegative())
    .refine((r) => Object.keys(r).length <= AUTH.maxRemoved, `at most ${AUTH.maxRemoved} removed ids`)
    .default({}),
});

/** "prefs": last start city/town and language. GPS-based places are never synced (client strips them). */
export const PrefsData = z.object({
  city: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
  place: z
    .object({
      label: ShortText(80),
      lat: z.number().min(6).max(38),
      lng: z.number().min(68).max(98),
    })
    .optional(),
  lang: z.enum(["en", "hi", "ta"]).optional(),
});

export const DATA_SCHEMAS = { saved: SavedData, prefs: PrefsData } as const;
export type DataKey = keyof typeof DATA_SCHEMAS;
export const isDataKey = (k: string): k is DataKey => k === "saved" || k === "prefs";

export const ClaimPollsBody = z
  .object({
    polls: z
      .array(z.object({ id: z.string().max(20), adminToken: z.string().min(10).max(64) }).strict())
      .min(1)
      .max(30),
  })
  .strict();

export const FeedbackBody = z
  .object({
    kind: z.enum(["data", "bug", "idea"]),
    message: z
      .string()
      .transform((s) => s.replace(/\r\n/g, "\n").trim())
      .pipe(z.string().min(3, "is too short").max(AUTH.feedbackChars, `must be at most ${AUTH.feedbackChars} characters`)),
    page: z
      .string()
      .max(300)
      .optional()
      .transform((p) => (p ? sanitizeNext(p) : undefined)),
    contact: ShortText(120).optional(),
  })
  .strict();

export const PasskeyRegisterOptionsBody = z
  .object({ name: ShortText(60).optional() })
  .strict();

/* ------------------------------ misc ------------------------------ */

/** Coarse device label for the sessions list – never the raw User-Agent. */
export function deviceLabel(ua: string | undefined): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/.test(ua)
      ? "Samsung Internet"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

/* ------------------------------ email text ------------------------------ */

const EMAIL_TEXT: Record<Lang, { subject: string; hello: string; body: string; button: string; ignore: string }> = {
  en: {
    subject: "Your Trippick sign-in link",
    hello: "Hello!",
    body: "Tap the button below to sign in to Trippick. The link works once and expires in 15 minutes.",
    button: "Sign in to Trippick",
    ignore: "If you didn't ask for this, you can ignore this email – nobody can sign in without the link.",
  },
  hi: {
    subject: "आपका Trippick साइन-इन लिंक",
    hello: "नमस्ते!",
    body: "Trippick में साइन इन करने के लिए नीचे दिया बटन दबाएँ। यह लिंक एक ही बार चलेगा और 15 मिनट में खत्म हो जाएगा।",
    button: "Trippick में साइन इन करें",
    ignore: "अगर आपने यह नहीं माँगा, तो इस ईमेल को अनदेखा करें – लिंक के बिना कोई साइन इन नहीं कर सकता।",
  },
  ta: {
    subject: "உங்கள் Trippick உள்நுழைவு இணைப்பு",
    hello: "வணக்கம்!",
    body: "Trippick-இல் உள்நுழைய கீழே உள்ள பொத்தானை அழுத்துங்கள். இந்த இணைப்பு ஒரு முறை மட்டுமே வேலை செய்யும், 15 நிமிடங்களில் காலாவதியாகும்.",
    button: "Trippick-இல் உள்நுழைக",
    ignore: "நீங்கள் இதைக் கேட்கவில்லை என்றால், இந்த மின்னஞ்சலைப் புறக்கணிக்கலாம் – இணைப்பு இல்லாமல் யாரும் உள்நுழைய முடியாது.",
  },
};

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** Subject + plain text + simple HTML for the magic-link email. */
export function magicLinkEmail(link: string, lang: Lang): { subject: string; text: string; html: string } {
  const s = EMAIL_TEXT[lang];
  const text = `${s.hello}\n\n${s.body}\n\n${link}\n\n${s.ignore}\n\n– Trippick`;
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;background:#fffbf5;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1c1917">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:700;color:#e8590c;margin:0 0 24px">Trippick</p>
<p style="font-size:16px;margin:0 0 12px">${escapeHtml(s.hello)}</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${escapeHtml(s.body)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#e8590c;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">${escapeHtml(s.button)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#78716c;margin:0 0 8px;word-break:break-all">${escapeHtml(link)}</p>
<p style="font-size:13px;line-height:1.5;color:#78716c;margin:0">${escapeHtml(s.ignore)}</p>
</div></body></html>`;
  return { subject: s.subject, text, html };
}
