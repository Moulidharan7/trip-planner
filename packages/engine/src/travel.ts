/**
 * Approximate travel estimates (road / train / flight) – no routing engine, labelled "approx." in the UI.
 * Calibrated against real door-to-door times for 12 popular routes (see test/travel.test.ts).
 */
import type { City, Destination, StateCode, TravelEstimate, TravelMode } from "@kc/schema";

export interface Point {
  lat: number;
  lng: number;
}

/** Where a trip starts: a city or a GPS point (optionally with the nearest airport code). */
export type Origin = City | (Point & { airport?: string });

/** Great-circle distance in km. */
export function haversineKm(a: Point, b: Point): number {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** North-east states: winding roads everywhere, so a higher road detour factor. */
const NE_STATES: ReadonlySet<StateCode> = new Set(["AR", "AS", "ML", "MN", "MZ", "NL", "SK", "TR"]);
/**
 * Overland routes to the NE (beyond Sikkim) cannot cut across Bangladesh: they go through the Siliguri
 * corridor, and to Tripura / Mizoram / Manipur on via Guwahati.
 */
const SILIGURI: Point = { lat: 26.71, lng: 88.43 };
const GUWAHATI: Point = { lat: 26.14, lng: 91.74 };
const VIA_SILIGURI: ReadonlySet<StateCode> = new Set(["AR", "AS", "ML", "MN", "MZ", "NL", "TR"]);
const VIA_GUWAHATI: ReadonlySet<StateCode> = new Set(["MN", "MZ", "TR"]);

/** Straight-line km along the overland path (via the Siliguri corridor for NE trips from the west). */
export function overlandKm(from: Point, dest: Pick<Destination, "lat" | "lng" | "state">): number {
  if (!VIA_SILIGURI.has(dest.state) || from.lng >= 89) return haversineKm(from, dest);
  const via = VIA_GUWAHATI.has(dest.state) && from.lng < 91 ? [SILIGURI, GUWAHATI] : [SILIGURI];
  let km = 0;
  let prev = from;
  for (const p of [...via, dest]) {
    km += haversineKm(prev, p);
    prev = p;
  }
  return km;
}

/** Islands – no road or train from the mainland. */
const ISLANDS: ReadonlySet<StateCode> = new Set(["AN", "LD"]);

/** Road km ÷ straight km. Plains/short ghats ≈1.3; high hills and the NE ≈1.45. */
export function roadFactor(dest: Pick<Destination, "state" | "stayAltitudeM">): number {
  return NE_STATES.has(dest.state) || dest.stayAltitudeM >= 1800 ? 1.45 : 1.3;
}

/** Extra hours for the climb to the stay altitude (ghat roads, hairpins). */
export function hillPenaltyHours(stayAltitudeM: number): number {
  if (stayAltitudeM > 2500) return 2.5;
  if (stayAltitudeM > 1800) return 1.5;
  if (stayAltitudeM > 1000) return 0.5;
  return 0;
}

/** Driving hours for a road distance: slow first 100 km (city exit, traffic), ~65 km/h highway after. */
export function roadHours(km: number): number {
  return km <= 100 ? km / 45 : 100 / 45 + (km - 100) / 65;
}

/** Daytime days lost for a one-way leg of `hours` (not overnight). */
export function dayCostForHours(hours: number): number {
  if (hours <= 3) return 0.25;
  if (hours <= 6) return 0.5;
  if (hours <= 11) return 1;
  return Math.ceil((hours / 11) * 2) / 2;
}

/** Day cost of an overnight leg: arrive in the morning, plus any daytime transfer after arrival. */
function overnightDayCost(transferHours: number): number {
  return transferHours <= 3 ? 0.25 : dayCostForHours(transferHours);
}

/**
 * Extra one-way days for public transport. Hub drive hours already cover the transfer, so only
 * `remote` ≥ 1 counts (permits, acclimatisation, multi-day transfers – Ladakh, Spiti, Tawang…).
 */
const extraDays = (dest: Destination) => (dest.remote >= 1 ? dest.remote : 0);

/** Round to the nearest half hour (min 0.5) – honest precision for an approximation. */
const half = (h: number) => Math.max(0.5, Math.round(h * 2) / 2);

/** Overnight windows (hours) – night bus / night train. */
const ROAD_NIGHT: [number, number] = [6.5, 12.5];
const TRAIN_NIGHT: [number, number] = [6.5, 14.5];
const inRange = (x: number, [lo, hi]: [number, number]) => x >= lo && x <= hi;

export interface TravelOpts {
  /** Allow night bus / night train legs (default true). */
  overnightOK?: boolean;
}

/**
 * Approximate one-way travel by one mode. Returns undefined if the mode makes no sense
 * (no railhead / airport, too short for a train or flight, island by road).
 */
export function estimateTravel(
  from: Origin,
  dest: Destination,
  mode: TravelMode,
  opts: TravelOpts = {},
): TravelEstimate | undefined {
  const overnightOK = opts.overnightOK ?? true;
  const straight = haversineKm(from, dest);
  const overland = overlandKm(from, dest);

  if (mode === "road") {
    if (ISLANDS.has(dest.state)) return undefined;
    const km = Math.round(overland * roadFactor(dest));
    const hours = half(roadHours(km) + hillPenaltyHours(dest.stayAltitudeM));
    const overnight = overnightOK && inRange(hours, ROAD_NIGHT);
    return { mode, km, hours, overnight, dayCost: overnight ? 0.25 : dayCostForHours(hours) };
  }

  if (mode === "train") {
    if (!dest.railhead || straight <= 150 || ISLANDS.has(dest.state)) return undefined;
    const trainPart = (overland * 1.2) / 55 + 1; // express trains ~55 km/h on ~1.2× straight distance, +1 h station overhead
    const transfer = dest.railhead.driveHours;
    const hours = half(trainPart + transfer);
    const km = Math.round(overland * 1.2 + transfer * 40);
    const overnight = overnightOK && inRange(trainPart, TRAIN_NIGHT);
    let dayCost: number;
    if (overnight) dayCost = overnightDayCost(transfer);
    else if (overnightOK && trainPart > TRAIN_NIGHT[1]) dayCost = Math.max(0.5, dayCostForHours(hours - 10)); // one night on board
    else dayCost = dayCostForHours(hours);
    return { mode, km, hours, overnight, dayCost: dayCost + extraDays(dest) };
  }

  // flight
  if (!dest.airport || straight <= 600) return undefined;
  if (from.airport && from.airport === dest.airport.code) return undefined;
  const hours = half(2.5 + straight / 700 + dest.airport.driveHours);
  const km = Math.round(straight + dest.airport.driveHours * 40);
  return { mode, km, hours, overnight: false, dayCost: dayCostForHours(hours) + extraDays(dest) };
}

/** All allowed travel options, best first (lowest dayCost, then fewest hours). */
export function travelOptions(
  from: Origin,
  dest: Destination,
  modes: readonly TravelMode[],
  overnightOK = true,
): TravelEstimate[] {
  const out: TravelEstimate[] = [];
  for (const m of modes) {
    const e = estimateTravel(from, dest, m, { overnightOK });
    if (e) out.push(e);
  }
  return out.sort((a, b) => a.dayCost - b.dayCost || a.hours - b.hours);
}
