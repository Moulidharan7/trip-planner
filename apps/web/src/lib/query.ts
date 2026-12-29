/**
 * URL ⇄ Query helpers. Short, shareable params, robust to bad input:
 *   c=bengaluru  d=3  m=1  g=family  k=1 (kids)  s=1 (seniors)
 *   l=hills,beach  i=snow  b=2 (max budget tier)  t=road,train (modes; omitted = all)
 *   o=0 (no overnight travel)  h=1 (hidden gems)  lw=1 (long weekend)  p=packed
 * Only non-default values are written, so links stay short.
 */
import type { DataBundle, Group, Interest, Landscape, Month, Query, TravelMode } from "@kc/schema";
import { defaultQuery } from "@kc/engine";

/*
 * Enum lists duplicated from @kc/schema on purpose: importing runtime values from the schema package pulls
 * Zod (~14 KB gz) into every island. `satisfies` keeps them in sync at compile time.
 */
export const GROUPS = ["family", "friends", "couple", "solo"] as const satisfies readonly Group[];
export const LANDSCAPES = ["hills", "beach", "forest", "desert", "backwaters", "plains"] as const satisfies readonly Landscape[];
export const INTERESTS = [
  "snow", "waterfalls", "pilgrimage", "wildlife", "heritage", "adventure", "beach", "food", "relax", "trekking", "nightlife",
] as const satisfies readonly Interest[];
export const MODES: TravelMode[] = ["road", "train", "flight"];
export const MAX_DAYS = 15;

function list<T extends string>(raw: string | null, allowed: readonly T[]): T[] {
  if (!raw) return [];
  const out = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is T => (allowed as readonly string[]).includes(s));
  return [...new Set(out)];
}

function int(raw: string | null, min: number, max: number): number | undefined {
  if (raw == null || raw === "") return undefined;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
}

const flag = (raw: string | null) => raw === "1" || raw === "true";

/**
 * Read a Query from URL params. `originId` is "" when `c` is missing/unknown (`hasCity` false) –
 * callers decide whether to ask for a city or use a remembered one.
 */
export function readQuery(
  input: string | URLSearchParams,
  cityIds: Iterable<string>,
  now = new Date(),
): { query: Query; hasCity: boolean } {
  const p = typeof input === "string" ? new URLSearchParams(input) : input;
  const ids = new Set(cityIds);
  const c = (p.get("c") ?? "").trim().toLowerCase();
  const hasCity = ids.has(c);
  const q = defaultQuery(hasCity ? c : "", now);

  const d = int(p.get("d"), 1, MAX_DAYS);
  if (d) q.days = d;
  const m = int(p.get("m"), 1, 12);
  if (m) q.month = m as Month;
  const g = (p.get("g") ?? "").toLowerCase();
  if ((GROUPS as readonly string[]).includes(g)) q.group = g as Group;
  q.kids = flag(p.get("k"));
  q.seniors = flag(p.get("s"));
  q.landscapes = list<Landscape>(p.get("l"), LANDSCAPES);
  q.interests = list<Interest>(p.get("i"), INTERESTS);
  const modes = list<TravelMode>(p.get("t"), MODES);
  if (modes.length) q.modes = modes;
  if (p.get("o") === "0") q.overnightOK = false;
  const b = int(p.get("b"), 1, 3);
  if (b) q.budget = b as 1 | 2 | 3;
  if (flag(p.get("h"))) q.hiddenGems = true;
  if (flag(p.get("lw"))) q.longWeekend = true;
  if (p.get("p") === "packed") q.pace = "packed";
  return { query: q, hasCity };
}

/** Serialise a Query to a short query string (without the leading "?"). */
export function writeQuery(q: Query, now = new Date()): string {
  const p = new URLSearchParams();
  if (q.originId) p.set("c", q.originId);
  p.set("d", String(q.days));
  if (q.month !== now.getMonth() + 1) p.set("m", String(q.month));
  if (q.group !== "family") p.set("g", q.group);
  if (q.kids) p.set("k", "1");
  if (q.seniors) p.set("s", "1");
  if (q.landscapes.length) p.set("l", q.landscapes.join(","));
  if (q.interests.length) p.set("i", q.interests.join(","));
  const modes = MODES.filter((m) => q.modes.includes(m));
  if (modes.length && modes.length < MODES.length) p.set("t", modes.join(","));
  if (!q.overnightOK) p.set("o", "0");
  if (q.budget) p.set("b", String(q.budget));
  if (q.hiddenGems) p.set("h", "1");
  if (q.longWeekend) p.set("lw", "1");
  if (q.pace === "packed") p.set("p", "packed");
  // URLSearchParams encodes "," as %2C – keep lists readable in shared links.
  return p.toString().replace(/%2C/g, ",");
}

/** localStorage key for the remembered origin city. */
export const CITY_KEY = "kc.city";

export function rememberedCity(): string | null {
  try {
    return localStorage.getItem(CITY_KEY);
  } catch {
    return null;
  }
}

export function rememberCity(id: string): void {
  try {
    localStorage.setItem(CITY_KEY, id);
  } catch {
    /* private mode – ignore */
  }
}

/**
 * Runtime bundle loader for islands. Same as lib/data.ts loadBundle(), but without that module's static
 * JSON import (which would inline the whole bundle into the island JS).
 */
let bundleCache: Promise<DataBundle> | undefined;
export function loadBundle(): Promise<DataBundle> {
  bundleCache ??= fetch("/data/bundle.json").then((r) => {
    if (!r.ok) throw new Error(`bundle ${r.status}`);
    return r.json() as Promise<DataBundle>;
  });
  bundleCache.catch(() => (bundleCache = undefined)); // allow retry
  return bundleCache;
}
