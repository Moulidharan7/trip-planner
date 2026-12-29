/**
 * Pure group-vote logic (no D1, no Hono): request validation, ids/tokens, tallies, winner, CORS origins.
 * Everything here is unit-tested in test/logic.test.ts.
 */
import { z } from "zod";

/* ----------------------------- limits ----------------------------- */

export const LIMITS = {
  title: 80,
  name: 40,
  note: 200,
  minOptions: 2,
  maxOptions: 5,
  maxVoters: 30,
  pollsPerHour: 10,
  votesPerHour: 60,
  pollTtlDays: 60,
  bodyBytes: 8 * 1024,
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

/* ---------------------------- validation --------------------------- */

const Slug = z.string().max(60).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be a destination id");

/** Collapse whitespace and strip control characters. The UI renders text only, never HTML. */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

const Text = (max: number, min = 1) =>
  z
    .string()
    .transform(cleanText)
    .pipe(z.string().min(min, "is required").max(max, `must be at most ${max} characters`));

export const CreatePollBody = z
  .object({
    title: Text(LIMITS.title),
    creatorName: Text(LIMITS.name),
    options: z
      .array(Slug)
      .min(LIMITS.minOptions, `pick at least ${LIMITS.minOptions} places`)
      .max(LIMITS.maxOptions, `pick at most ${LIMITS.maxOptions} places`)
      .refine((a) => new Set(a).size === a.length, "places must be different"),
    originId: Slug.optional(),
    days: z.number().int().min(1).max(30).optional(),
    month: z.number().int().min(1).max(12).optional(),
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict();
export type CreatePollBody = z.infer<typeof CreatePollBody>;

export const VoteBody = z
  .object({
    voterName: Text(LIMITS.name),
    votes: z
      .record(Slug, z.union([z.literal(1), z.literal(-1)]))
      .refine((v) => Object.keys(v).length > 0, "vote on at least one place"),
    note: z
      .string()
      .transform(cleanText)
      .pipe(z.string().max(LIMITS.note, `must be at most ${LIMITS.note} characters`))
      .optional(),
  })
  .strict();
export type VoteBody = z.infer<typeof VoteBody>;

/** Poll ids: 10 chars from a 58-char alphabet (no 0/O/1/l/I look-alikes) ≈ 58 bits of entropy. */
export const ID_ALPHABET = "23456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
export const POLL_ID_RE = /^[23456789a-km-zA-HJ-NP-Z]{10}$/;

/** Unbiased random string from ID_ALPHABET using crypto.getRandomValues (rejection sampling). */
export function randomId(length = 10): string {
  const n = ID_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b < limit && out.length < length) out += ID_ALPHABET[b % n];
    }
  }
  return out;
}

/** Admin token: 32 random chars (~187 bits). Only its SHA-256 is stored. */
export const newAdminToken = () => randomId(32);

/** Hex SHA-256 (used for admin tokens and to avoid storing raw IPs). */
export async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Case/space-insensitive voter key: one row per (poll, voter name). */
export const voterKey = (name: string) => cleanText(name).toLowerCase();

/** Format a zod error as one short readable line: "options: pick at least 2 places". */
export function zodMessage(err: z.ZodError): string {
  const issue = err.issues[0];
  if (!issue) return "invalid request";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

/** Returns the first vote key that is not an option of the poll, if any. */
export function unknownOption(votes: Record<string, number>, options: string[]): string | undefined {
  return Object.keys(votes).find((k) => !options.includes(k));
}

/* ------------------------------ tally ------------------------------ */

export interface Tally {
  up: number;
  down: number;
}

/** Count 👍/👎 per option. Votes for ids that are not options are ignored. */
export function tally(options: string[], ballots: Record<string, number>[]): Record<string, Tally> {
  const t: Record<string, Tally> = {};
  for (const o of options) t[o] = { up: 0, down: 0 };
  for (const b of ballots) {
    for (const [id, v] of Object.entries(b)) {
      const row = t[id];
      if (!row) continue;
      if (v === 1) row.up++;
      else if (v === -1) row.down++;
    }
  }
  return t;
}

/**
 * Winner = highest (up − down), then most 👍, then fewest 👎. Returns null when nobody has a positive
 * score or the top is an exact tie (the UI then says "tie" instead of picking one at random).
 */
export function winner(options: string[], t: Record<string, Tally>): string | null {
  const ranked = rank(options, t);
  const [a, b] = ranked;
  if (!a) return null;
  const sa = score(t[a]);
  if (sa <= 0) return null;
  if (b && cmp(t[a], t[b]) === 0) return null;
  return a;
}

/** Options sorted best-first (stable: keeps the creator's order on exact ties). */
export function rank(options: string[], t: Record<string, Tally>): string[] {
  return [...options].sort((x, y) => cmp(t[x], t[y]));
}

const score = (r: Tally | undefined) => (r ? r.up - r.down : 0);
function cmp(x: Tally | undefined, y: Tally | undefined): number {
  const a = x ?? { up: 0, down: 0 };
  const b = y ?? { up: 0, down: 0 };
  return score(b) - score(a) || b.up - a.up || a.down - b.down;
}

/* ------------------------------ CORS ------------------------------ */

/** Parse the comma-separated ALLOWED_ORIGINS var. */
export function parseOrigins(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

/** Echo the origin back only if it is allowed (no wildcard). */
export function allowOrigin(origin: string | undefined, allowed: string[]): string | null {
  if (!origin) return null;
  return allowed.includes(origin) ? origin : null;
}

/* --------------------------- rate limits --------------------------- */

/** Fixed one-hour window bucket for a timestamp. */
export const hourBucket = (now: number) => Math.floor(now / HOUR_MS);
