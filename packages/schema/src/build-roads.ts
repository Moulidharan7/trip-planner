/**
 * Build-time script: real road distance + drive time for every curated city × destination pair
 * → data/curated/roads.json (committed; loaded into the bundle by build.ts, used by the engine).
 *
 * Source: OpenStreetMap road data routed by the public OSRM demo server (table service). Build time only –
 * the browser never calls OSRM. Polite: ≤100 coordinates per request, ≥1.1 s between requests, a UA header,
 * retries with backoff, and every raw response is cached in data/raw/roads/ (gitignored).
 *
 * Incremental: only pairs missing from roads.json are computed (new destinations / cities).
 *   pnpm --filter @kc/schema roads          → add missing pairs
 *   pnpm --filter @kc/schema roads --all    → recompute every pair (uses the cache – no network if unchanged)
 *
 * Output: { [cityId]: { [destinationId]: [km, hours] } } – km rounded to integers, hours to 0.1, hours already
 * include the India factor below (OSRM times are free-flow car times).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { City, Destination, RoadTable } from "./index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const cur = join(root, "data/curated");
const raw = join(root, "data/raw/roads");
const OUT = join(cur, "roads.json");
mkdirSync(raw, { recursive: true });

const OSRM = "https://router.project-osrm.org/table/v1/driving/";
const UA = "Trippick/0.1 (https://github.com/Moulidharan7/trip-planner)";
const MAX_COORDS = 100;
const GAP_MS = 1100;
const all = process.argv.includes("--all");

interface Pt {
  id: string;
  lat: number;
  lng: number;
}

/* ------------------------------ India factor ------------------------------ */
/**
 * OSRM's car profile assumes free-flow speeds (trunk 85 km/h, primary 65 km/h) with no trucks, tolls, towns,
 * speed breakers or city traffic. Fitted against 30 well-known Indian routes (typical real drive times):
 * ×1.4 (highway averages ≈60 km/h, not 85) + 15 min to get out of the city, plus 1 h (stay > 1,800 m) or 2 h
 * (> 2,500 m) for the last climb – narrow ghats, hairpins, landslide stretches that OSRM rates like any trunk
 * road. Mean error on the 30 routes ≈9 % (free-flow OSRM times alone: ≈36 %, always too fast).
 */
export function indiaHours(osrmHours: number, stayAltitudeM: number): number {
  const climb = stayAltitudeM > 2500 ? 2 : stayAltitudeM > 1800 ? 1 : 0;
  return osrmHours * 1.4 + 0.25 + climb;
}

/* ------------------------------ data ------------------------------ */
const cities = parse(readFileSync(join(cur, "cities.yaml"), "utf8")) as City[];
const destinations = readdirSync(join(cur, "destinations"))
  .filter((f) => f.endsWith(".yaml"))
  .sort()
  .map((f) => parse(readFileSync(join(cur, "destinations", f), "utf8")) as Destination);
const old: RoadTable = !all && existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};

/**
 * Where the road ends when the destination's point is not on a road (it must snap within 5 km):
 * Chilika's point is mid-lagoon → Barkul/Balugaon on NH16, the main boat jetty.
 * Hogenakkal's point snaps to a Karnataka-bank track → the Tamil Nadu village (15 km from Pennagaram).
 */
const ROAD_END: Record<string, { lat: number; lng: number }> = {
  chilika: { lat: 19.74, lng: 85.21 },
  hogenakkal: { lat: 12.1206, lng: 77.779 },
};
/**
 * Left out on purpose (engine keeps its estimate): Kedarnath's last 16 km are a trek, so a drive time to
 * Gaurikund would look shorter than the real journey.
 */
const NO_ROAD = new Set(["kedarnath"]);

/** Islands – no road from the mainland. */
const ISLANDS = new Set(["AN", "LD"]);
/**
 * North Bengal, Sikkim and the NE are reached through the Siliguri corridor. OSRM ignores borders and would
 * happily drive through Nepal or Bangladesh, so trips there from the rest of India are routed in two legs via
 * Dalkhola (on NH27, where the Delhi and Kolkata highways meet before Siliguri).
 */
const GATEWAY: Pt = { id: "_dalkhola", lat: 25.875, lng: 87.84 };
const CORRIDOR_STATES = new Set(["SK", "AS", "AR", "ML", "MN", "MZ", "NL", "TR"]);
const viaCorridor = (c: Pt, d: Destination) =>
  c.lng < 89 && (CORRIDOR_STATES.has(d.state) || (d.state === "WB" && d.lat > 26.3));

function haversineKm(a: Pt | Destination, b: Pt | Destination): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/* ------------------------------ OSRM ------------------------------ */
interface TableResponse {
  code: string;
  message?: string;
  distances?: (number | null)[][];
  durations?: (number | null)[][];
  sources?: { distance: number }[];
  destinations?: { distance: number }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let lastRequest = 0;
let requests = 0;

/** One table request (cached on disk by URL). */
async function table(srcs: Pt[], dsts: Pt[]): Promise<TableResponse> {
  const coords = [...srcs, ...dsts].map((p) => `${p.lng.toFixed(4)},${p.lat.toFixed(4)}`).join(";");
  const url =
    `${OSRM}${coords}?sources=${srcs.map((_, i) => i).join(";")}` +
    `&destinations=${dsts.map((_, i) => srcs.length + i).join(";")}&annotations=distance,duration`;
  const file = join(raw, `${createHash("sha1").update(url).digest("hex").slice(0, 16)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as TableResponse;

  for (let attempt = 0; ; attempt++) {
    const wait = lastRequest + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();
    requests++;
    try {
      const res = await fetch(url, { headers: { "user-agent": UA } });
      if (res.ok) {
        const body = (await res.json()) as TableResponse;
        if (body.code !== "Ok") throw new Error(`OSRM ${body.code}: ${body.message ?? ""}`);
        writeFileSync(file, JSON.stringify(body));
        return body;
      }
      if (res.status !== 429 && res.status < 500) throw new Error(`OSRM HTTP ${res.status}: ${await res.text()}`);
      console.warn(`  HTTP ${res.status}, retrying`);
    } catch (e) {
      if (attempt >= 5 || String(e).includes("HTTP 4")) throw e;
      console.warn(`  ${(e as Error).message}, retrying`);
    }
    if (attempt >= 5) throw new Error(`OSRM: giving up after ${attempt + 1} attempts`);
    await sleep(2000 * 2 ** attempt);
  }
}

/** Raw OSRM legs: from id → to id → [km, free-flow hours]. Points that snap > 5 km from a road are dropped. */
type Legs = Map<string, Map<string, [number, number]>>;
const MAX_SNAP_M = 5000;

async function matrix(srcs: Pt[], dsts: Pt[], legs: Legs) {
  const srcChunk = Math.min(srcs.length, Math.floor(MAX_COORDS / 2));
  for (let i = 0; i < srcs.length; i += srcChunk) {
    const s = srcs.slice(i, i + srcChunk);
    const dstChunk = MAX_COORDS - s.length;
    for (let j = 0; j < dsts.length; j += dstChunk) {
      const d = dsts.slice(j, j + dstChunk);
      const r = await table(s, d);
      s.forEach((sp, a) => {
        if ((r.sources?.[a]?.distance ?? 0) > MAX_SNAP_M) return console.warn(`  skip ${sp.id}: snaps ${Math.round(r.sources![a]!.distance)} m from a road`);
        const row = legs.get(sp.id) ?? legs.set(sp.id, new Map()).get(sp.id)!;
        d.forEach((dp, b) => {
          if ((r.destinations?.[b]?.distance ?? 0) > MAX_SNAP_M) return;
          const m = r.distances?.[a]?.[b];
          const sec = r.durations?.[a]?.[b];
          if (m != null && sec != null && m > 0) row.set(dp.id, [m / 1000, sec / 3600]);
        });
      });
    }
  }
}

/* ------------------------------ main ------------------------------ */
const mainland = destinations.filter((d) => !ISLANDS.has(d.state) && !NO_ROAD.has(d.id));
const missing = (c: City) => mainland.filter((d) => !old[c.id]?.[d.id] && haversineKm(c, d) >= 15);
const srcCities = cities.filter((c) => missing(c).length);
const dstIds = new Set(srcCities.flatMap((c) => missing(c).map((d) => d.id)));
const dsts: Pt[] = mainland.filter((d) => dstIds.has(d.id)).map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, ...ROAD_END[d.id] }));

if (!dsts.length) {
  console.log("roads.json is complete – nothing to do.");
  process.exit(0);
}
console.log(`computing ${srcCities.length} cities × ${dsts.length} destinations…`);

const needGateway = srcCities.some((c) => missing(c).some((d) => viaCorridor(c, d)));
const legs: Legs = new Map();
await matrix(
  [...srcCities, ...(needGateway ? [GATEWAY] : [])],
  [...dsts, ...(needGateway ? [GATEWAY] : [])],
  legs,
);

const out: RoadTable = structuredClone(old);
const skipped: string[] = [];
let added = 0;
for (const c of srcCities) {
  for (const d of missing(c)) {
    let leg = legs.get(c.id)?.get(d.id);
    if (viaCorridor(c, d)) {
      const a = legs.get(c.id)?.get(GATEWAY.id);
      const b = legs.get(GATEWAY.id)?.get(d.id);
      leg = a && b ? [a[0] + b[0], a[1] + b[1]] : undefined;
    }
    const straight = haversineKm(c, d);
    // no route (island, ferry-only) or absurd: shorter than the crow flies, or a > 3.5× detour
    if (!leg || leg[0] < straight * 0.95 || leg[0] > straight * 3.5 + 50 || leg[1] <= 0) {
      skipped.push(`${c.id}→${d.id}${leg ? ` (${Math.round(leg[0])} km vs ${Math.round(straight)} km straight)` : ""}`);
      continue;
    }
    const km = Math.round(leg[0]);
    const hours = Math.round(indiaHours(leg[1], d.stayAltitudeM) * 10) / 10;
    (out[c.id] ??= {})[d.id] = [km, hours];
    added++;
  }
}

/** One city per line, keys sorted – small diffs when the lead re-runs the script. */
const ids = Object.keys(out).sort();
const lines = ids.map((id) => {
  const row = out[id]!;
  const sorted = Object.fromEntries(Object.keys(row).sort().map((k) => [k, row[k]]));
  return `  ${JSON.stringify(id)}: ${JSON.stringify(sorted)}`;
});
writeFileSync(OUT, `{\n${lines.join(",\n")}\n}\n`);
console.log(`+${added} pairs (${requests} OSRM requests) → data/curated/roads.json`);
if (skipped.length) console.log(`skipped ${skipped.length}: ${skipped.join(", ")}`);
