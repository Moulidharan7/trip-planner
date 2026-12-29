/**
 * @kc/engine – PUBLIC API (contract). Pure functions, no I/O, no DOM.
 * The web app and worker import ONLY from this file. Keep these signatures stable;
 * the engine worker replaces the naive bodies below with the real implementation.
 */
import type {
  City,
  DataBundle,
  Destination,
  Holiday,
  ItineraryDay,
  LongWeekend,
  Query,
  Result,
  TravelEstimate,
  TravelMode,
  WeeklyOff,
  StateCode,
} from "@kc/schema";

export interface Point {
  lat: number;
  lng: number;
}

/** Great-circle distance in km. */
export function haversineKm(a: Point, b: Point): number {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Approximate one-way travel by one mode (road / train / flight). Returns undefined if the mode makes no sense. */
export function estimateTravel(
  from: City | (Point & { airport?: string }),
  dest: Destination,
  mode: TravelMode,
): TravelEstimate | undefined {
  // NAIVE STUB – engine worker replaces.
  const km = Math.round(haversineKm(from, dest) * 1.35);
  if (mode !== "road") return undefined;
  const hours = Math.round((km / 50) * 10) / 10;
  return { mode, km, hours, overnight: false, dayCost: hours <= 4 ? 0.5 : 1 };
}

/** Rank all destinations for a query. Results sorted best-first; excluded ones omitted unless includeExcluded. */
export function rank(query: Query, data: DataBundle, opts: { includeExcluded?: boolean } = {}): Result[] {
  // NAIVE STUB – engine worker replaces.
  const city = data.cities.find((c) => c.id === query.originId);
  if (!city) return [];
  return data.destinations
    .map((d) => {
      const travel = estimateTravel(query.originPoint ?? city, d, "road")!;
      const score = Math.max(0, Math.min(100, Math.round(d.fit[query.group] * 20 - travel.hours)));
      return {
        id: d.id,
        score,
        travel,
        options: [travel],
        reasons: [{ code: "reason.groupFit", params: { group: query.group } }],
        warnings: [],
        daysThere: Math.max(0, query.days - 2 * travel.dayCost),
      } as Result;
    })
    .filter((r) => opts.includeExcluded || !r.excluded)
    .sort((a, b) => b.score - a.score);
}

/** Explain a single destination for this query, including why it was excluded/low ("Why not X?"). */
export function explain(query: Query, data: DataBundle, destinationId: string): Result | undefined {
  return rank(query, data, { includeExcluded: true }).find((r) => r.id === destinationId);
}

/** Day-by-day plan for a destination given the chosen result (travel) and pace. */
export function buildItinerary(
  dest: Destination,
  result: Pick<Result, "travel" | "daysThere">,
  totalDays: number,
  pace: "relaxed" | "packed" = "relaxed",
): ItineraryDay[] {
  // NAIVE STUB – engine worker replaces.
  const perDay = pace === "packed" ? 4 : 3;
  return Array.from({ length: totalDays }, (_, i) => ({
    day: i + 1,
    title: { code: "itin.day", params: { n: i + 1 } },
    items: dest.places.slice(i * perDay, i * perDay + perDay).map((p) => ({ kind: "place" as const, text: p.name, placeType: p.type })),
  }));
}

export interface LongWeekendOptions {
  /** Only windows starting on/after this date (YYYY-MM-DD). */
  from?: string;
  to?: string;
  state?: StateCode;
  weeklyOff: WeeklyOff;
  /** Max leave days to bridge (0 = only natural long weekends). */
  maxLeaves: number;
  /** Treat central restricted holidays as days off. */
  includeRestricted?: boolean;
  /** Minimum consecutive days off to count as a window (default 3). */
  minDays?: number;
}

/** Find long weekends and "take N leaves, get M days" bridges. */
export function findLongWeekends(holidays: Holiday[], opts: LongWeekendOptions): LongWeekend[] {
  // NAIVE STUB – engine worker replaces.
  void holidays;
  void opts;
  return [];
}

/** Parse free text like "5 days family hills from Chennai in Jan" (English + common Hinglish/Tanglish words). */
export function parseQuery(text: string, cities: City[]): Partial<Query> {
  // NAIVE STUB – engine worker replaces.
  const lower = text.toLowerCase();
  const city = cities.find((c) => lower.includes(c.name.toLowerCase()) || c.aliases.some((a) => lower.includes(a)));
  const days = lower.match(/(\d+)\s*(day|din|naal)/)?.[1];
  return { ...(city && { originId: city.id }), ...(days && { days: Number(days) }) };
}

/** Sensible defaults for a query (used by the web form and URL state). */
export function defaultQuery(originId: string, now = new Date()): Query {
  return {
    originId,
    days: 3,
    month: (now.getMonth() + 1) as Query["month"],
    group: "family",
    kids: false,
    seniors: false,
    landscapes: [],
    interests: [],
    modes: ["road", "train", "flight"],
    overnightOK: true,
  };
}
