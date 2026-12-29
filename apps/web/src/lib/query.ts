/**
 * URL ⇄ Query helpers. Short, shareable params, robust to bad input:
 *   c=bengaluru  d=3  m=1  g=family  k=1 (kids)  s=1 (seniors)
 *   l=hills,beach  i=snow  b=2 (max budget tier)  t=road,train (modes; omitted = all)
 *   o=0 (no overnight travel)  h=1 (hidden gems)  lw=1 (long weekend)  p=packed
 *   at=12.97,77.75 (exact start point; `c` stays = nearest curated city)  n=Whitefield (its name)  me=1 (from GPS)
 *   r=100 (only places within 100 km straight-line of the start point; omitted = any distance)
 * Only non-default values are written, so links stay short.
 */
import type { Group, Interest, Landscape, Month, Query, TravelMode } from "@kc/schema";
import { defaultQuery } from "@kc/engine";
import { inIndia, roundPoint } from "./places";

/**
 * A start point finer than a curated city: a town/suburb picked in the list, or the user's GPS position
 * (`me`, always rounded to 2 decimals ≈ 1 km). The Query keeps `originId` = nearest curated city.
 */
export interface OriginPlace {
  /** "Whitefield" (picked) or "Whitefield, Bengaluru" (near-label for GPS); "" if unknown */
  label: string;
  lat: number;
  lng: number;
  /** true when it came from "Use my location" */
  me: boolean;
}

export interface ReadResult {
  query: Query;
  hasCity: boolean;
  /** Set when the URL (or remembered origin) has a valid start point; `query.originPoint` matches it. */
  place?: OriginPlace;
}

/** Clean a user-supplied place label: no markup or control characters, single spaces, ≤ 60 chars. */
export function cleanLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/[<>"'`\\{}\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
}

/** Validate + round a point: inside India, 2 decimals for GPS, otherwise 3 (~100 m, a town centre). */
function cleanPoint(lat: unknown, lng: unknown, me: boolean): { lat: number; lng: number } | undefined {
  const la = Number(lat);
  const ln = Number(lng);
  if (typeof lat === "string" && lat.trim() === "") return undefined;
  if (!Number.isFinite(la) || !Number.isFinite(ln) || !inIndia(la, ln)) return undefined;
  return roundPoint({ lat: la, lng: ln }, me ? 2 : 3);
}

/** Parse `at=<lat>,<lng>` + `n` + `me` into an OriginPlace (undefined if missing/invalid). */
function readPlace(p: URLSearchParams): OriginPlace | undefined {
  const m = (p.get("at") ?? "").trim().match(/^(-?\d{1,2}(?:\.\d{1,6})?),\s*(-?\d{1,3}(?:\.\d{1,6})?)$/);
  if (!m) return undefined;
  const me = flag(p.get("me"));
  const pt = cleanPoint(m[1], m[2], me);
  return pt && { ...pt, label: cleanLabel(p.get("n")), me };
}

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
/** Distance slider: 50 km steps up to RADIUS_MAX; the stop after it means "any distance" (no filter). */
export const RADIUS_STEP = 50;
export const RADIUS_MAX = 1000;

/** Clamp a radius to the slider's stops; undefined (= any distance) for missing, invalid or beyond-max values. */
export function cleanRadius(raw: unknown): number | undefined {
  const n = Number(raw);
  if (raw == null || raw === "" || !Number.isFinite(n) || n <= 0 || n > RADIUS_MAX) return undefined;
  return Math.max(RADIUS_STEP, Math.round(n / RADIUS_STEP) * RADIUS_STEP);
}

function list<T extends string>(raw: string | null, allowed: readonly T[]): T[] {
  if (!raw) return [];
  const out = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is T => (allowed as readonly string[]).includes(s));
  return [...new Set(out)];
}

const flag = (raw: string | null) => raw === "1" || raw === "true";

function int(raw: string | null, min: number, max: number): number | undefined {
  if (raw == null || raw === "") return undefined;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
}


/**
 * Read a Query from URL params. `originId` is "" when `c` is missing/unknown (`hasCity` false) –
 * callers decide whether to ask for a city or use a remembered one (see withRememberedOrigin).
 * A valid `at` (only together with a known `c`) sets `query.originPoint` and returns `place`.
 */
export function readQuery(input: string | URLSearchParams, cityIds: Iterable<string>, now = new Date()): ReadResult {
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
  const r = cleanRadius(p.get("r"));
  if (r) q.maxKm = r;
  const place = hasCity ? readPlace(p) : undefined;
  if (place) q.originPoint = { lat: place.lat, lng: place.lng };
  return place ? { query: q, hasCity, place } : { query: q, hasCity };
}

/**
 * Serialise a Query to a short query string (without the leading "?"). `q.originPoint` becomes `at`
 * (rounded: 2 decimals when `place.me`, else 3); `place` adds its name (`n`) and the GPS flag (`me`).
 */
export function writeQuery(q: Query, now = new Date(), place?: Pick<OriginPlace, "label" | "me"> | null): string {
  const p = new URLSearchParams();
  if (q.originId) p.set("c", q.originId);
  const pt = q.originId && q.originPoint ? cleanPoint(q.originPoint.lat, q.originPoint.lng, !!place?.me) : undefined;
  if (pt) {
    p.set("at", `${pt.lat},${pt.lng}`);
    const label = cleanLabel(place?.label);
    if (label) p.set("n", label);
    if (place?.me) p.set("me", "1");
  }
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
  const r = cleanRadius(q.maxKm);
  if (r) p.set("r", String(r));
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

/** localStorage key for the remembered town / GPS start point (JSON: c, label, lat, lng, me). */
export const PLACE_KEY = "kc.place";

/**
 * Remembered start point for curated city `cityId` (ignored if it belongs to another city – e.g. the
 * long-weekend page changed kc.city since). Exported for tests.
 */
export function rememberedPlace(cityId: string): OriginPlace | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "null") as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object" || raw.c !== cityId) return undefined;
    const me = raw.me === true;
    const pt = cleanPoint(raw.lat, raw.lng, me);
    return pt && { ...pt, label: cleanLabel(typeof raw.label === "string" ? raw.label : ""), me };
  } catch {
    return undefined;
  }
}

/** Remember the origin: kc.city (id, as before) + kc.place (cleared when a plain city was picked). */
export function rememberOrigin(cityId: string, place?: OriginPlace | null): void {
  rememberCity(cityId);
  try {
    const pt = place && cleanPoint(place.lat, place.lng, place.me);
    if (pt) localStorage.setItem(PLACE_KEY, JSON.stringify({ c: cityId, label: cleanLabel(place.label), ...pt, me: place.me }));
    else localStorage.removeItem(PLACE_KEY);
  } catch {
    /* private mode – ignore */
  }
}

/** Set the origin on a query: curated city id + (for a town/GPS start) `originPoint`, cleared otherwise. */
export function applyOrigin(q: Query, cityId: string, place?: OriginPlace | null): Query {
  const { originPoint: _drop, ...rest } = q;
  return place ? { ...rest, originId: cityId, originPoint: { lat: place.lat, lng: place.lng } } : { ...rest, originId: cityId };
}

/**
 * When the URL has no city, fall back to the remembered city (+ its remembered town/GPS point).
 * URLs with a city are returned unchanged, so old links behave exactly as before.
 */
export function withRememberedOrigin(r: ReadResult, cityIds: Iterable<string>): ReadResult {
  if (r.hasCity) return r;
  const saved = rememberedCity();
  if (!saved || ![...cityIds].includes(saved)) return r;
  const query: Query = { ...r.query, originId: saved };
  const place = rememberedPlace(saved);
  if (!place) return { query, hasCity: true };
  query.originPoint = { lat: place.lat, lng: place.lng };
  return { query, hasCity: true, place };
}

export { loadBundle } from "./client";
