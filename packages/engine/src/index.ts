/**
 * @kc/engine – PUBLIC API (contract). Pure functions, no I/O, no DOM.
 * The web app and worker import ONLY from this file. Keep these signatures stable.
 * Implementation: travel.ts (estimates), rank.ts (filters/score/reasons), itinerary.ts, parse.ts, messages.ts.
 */
import type { City, DataBundle, Destination, ItineraryDay, Query, Result, TravelEstimate, TravelMode } from "@kc/schema";
import { planItinerary } from "./itinerary.ts";
import { parseText } from "./parse.ts";
import { explainOne, rankAll } from "./rank.ts";
import { estimateTravel as estimate, type Point, type TravelOpts } from "./travel.ts";

export { haversineKm, travelOptions, dayCostForHours, type Point, type Origin, type TravelOpts } from "./travel.ts";
export { ENGINE_MESSAGES_EN, MONTHS_EN, formatMsg } from "./messages.ts";
export { WEIGHTS } from "./rank.ts";

/**
 * Approximate one-way travel by one mode (road / train / flight). Returns undefined if the mode makes no sense.
 * `opts.overnightOK` (default true) lets 7–12 h road / 7–14 h train legs run overnight (dayCost 0.25).
 */
export function estimateTravel(
  from: City | (Point & { airport?: string }),
  dest: Destination,
  mode: TravelMode,
  opts: TravelOpts = {},
): TravelEstimate | undefined {
  return estimate(from, dest, mode, opts);
}

/** Rank all destinations for a query. Results sorted best-first; excluded ones omitted unless includeExcluded. */
export function rank(query: Query, data: DataBundle, opts: { includeExcluded?: boolean } = {}): Result[] {
  return rankAll(query, data, opts);
}

/** Explain a single destination for this query, including why it was excluded/low ("Why not X?"). */
export function explain(query: Query, data: DataBundle, destinationId: string): Result | undefined {
  return explainOne(query, data, destinationId);
}

/** Day-by-day plan for a destination given the chosen result (travel) and pace. */
export function buildItinerary(
  dest: Destination,
  result: Pick<Result, "travel" | "daysThere">,
  totalDays: number,
  pace: "relaxed" | "packed" = "relaxed",
): ItineraryDay[] {
  return planItinerary(dest, result, totalDays, pace);
}

export { findLongWeekends, type LongWeekendOptions } from "./longweekends.ts";

/** Parse free text like "5 days family hills from Chennai in Jan" (English + common Hinglish/Tanglish words). */
export function parseQuery(text: string, cities: City[]): Partial<Query> {
  return parseText(text, cities);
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
