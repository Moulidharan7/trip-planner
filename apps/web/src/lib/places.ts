/**
 * Every Indian town / city suburb for the origin picker and "Use my location" (client-safe).
 * The list (/data/places.json, ~240 KB gz) is fetched lazily – only when the user types or locates –
 * never imported statically, so it stays out of every island bundle.
 */
import { haversineKm } from "@kc/engine";
import type { City } from "@kc/schema";

/** One row of places.json: [name, stateCode, lat, lng, kind ("t" town | "s" suburb), near (parent town)]. */
export type PlaceRow = [string, string, number, number, "t" | "s", string];

export interface Place {
  name: string;
  /** State / UT code, e.g. "KA" */
  state: string;
  lat: number;
  lng: number;
  kind: "t" | "s";
  /** Parent town for suburbs ("" for towns) */
  near: string;
  /** Normalised name for search */
  key: string;
}

type LatLng = { lat: number; lng: number };

/** Lower-case, strip accents and punctuation: "K.T. Jambanna" → "kt jambanna". */
export const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Turn raw rows into Place objects (bad rows are skipped). Exported for tests. */
export function toPlaces(rows: unknown[]): Place[] {
  const out: Place[] = [];
  for (const r of rows) {
    if (!Array.isArray(r) || typeof r[0] !== "string" || typeof r[2] !== "number" || typeof r[3] !== "number") continue;
    const [name, state, lat, lng, kind, near] = r as PlaceRow;
    out.push({ name, state: String(state ?? ""), lat, lng, kind: kind === "s" ? "s" : "t", near: kind === "s" ? String(near ?? "") : "", key: normName(name) });
  }
  return out;
}

let cache: Promise<Place[]> | undefined;

/** Fetch /data/places.json once (cached promise). A failed load is forgotten so the next call retries. */
export function loadPlaces(url = "/data/places.json"): Promise<Place[]> {
  cache ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`places.json: ${r.status}`);
      return r.json() as Promise<{ places?: unknown[] }>;
    })
    .then((j) => toPlaces(Array.isArray(j.places) ? j.places : []))
    .catch((e: unknown) => {
      cache = undefined;
      throw e;
    });
  return cache;
}

/**
 * Search places by name. Case/diacritic-insensitive. Order: whole-name prefix, then word prefix
 * ("nagar" → "Anna Nagar"), then substring; towns before suburbs; then list order (= importance).
 */
export function searchPlaces(query: string, places: Place[], limit = 30): Place[] {
  const q = normName(query);
  if (!q) return [];
  const buckets: Place[][] = [[], [], [], [], [], []];
  for (const p of places) {
    let tier: number;
    if (p.key.startsWith(q)) tier = 0;
    else if (p.key.includes(` ${q}`)) tier = 1;
    else if (p.key.includes(q)) tier = 2;
    else continue;
    buckets[tier * 2 + (p.kind === "s" ? 1 : 0)]!.push(p);
  }
  const out: Place[] = [];
  for (const b of buckets) {
    for (const p of b) {
      out.push(p);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** Distance (km) under which a town or suburb is a good "Near …" label. */
export const NEAR_KM = 15;

/**
 * Best label place for a point: the nearest town/suburb within NEAR_KM, otherwise the nearest town
 * (rural spots → "Near <town>"). Undefined only for an empty list.
 */
export function nearestPlace(point: LatLng, places: Place[]): Place | undefined {
  let best: Place | undefined;
  let bestKm = Infinity;
  let bestTown: Place | undefined;
  let bestTownKm = Infinity;
  for (const p of places) {
    const km = haversineKm(point, p);
    if (km < bestKm) [best, bestKm] = [p, km];
    if (p.kind === "t" && km < bestTownKm) [bestTown, bestTownKm] = [p, km];
  }
  return bestKm <= NEAR_KM ? best : bestTown ?? best;
}

/** Nearest curated city (the engine's fallback origin + airport). */
export function nearestCity<C extends Pick<City, "lat" | "lng">>(point: LatLng, cities: C[]): C | undefined {
  let best: C | undefined;
  let bestKm = Infinity;
  for (const c of cities) {
    const km = haversineKm(point, c);
    if (km < bestKm) [best, bestKm] = [c, km];
  }
  return best;
}

/** Short area name: "Whitefield, Bengaluru" for suburbs, "Hosur" for towns. */
export const areaName = (p: Pick<Place, "name" | "kind" | "near">) => (p.kind === "s" && p.near ? `${p.name}, ${p.near}` : p.name);

/** Disambiguation shown next to a search hit: "Chennai, TN" (suburb) or "TN" (town). */
export const placeContext = (p: Pick<Place, "kind" | "near" | "state">) => (p.kind === "s" && p.near ? `${p.near}, ${p.state}` : p.state);

/** Rough India bounding box (mainland + islands) for validating points. */
export const inIndia = (lat: number, lng: number) => lat >= 6 && lat <= 37.6 && lng >= 68 && lng <= 97.5;

/** Round coordinates (default 2 decimals ≈ 1 km) so a shared link never reveals an exact address. */
export const roundPoint = (p: LatLng, decimals = 2): LatLng => {
  const f = 10 ** decimals;
  return { lat: Math.round(p.lat * f) / f, lng: Math.round(p.lng * f) / f };
};
