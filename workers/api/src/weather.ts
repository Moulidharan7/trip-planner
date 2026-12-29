/**
 * GET /api/weather?lat=&lng=[&alt=] – live 5-day forecast for a place in India.
 * `alt` (metres, optional) corrects temperatures for hill stations the weather model's terrain smooths out.
 *
 * Proxies MET Norway Locationforecast 2.0 "compact" (free, CC BY 4.0) and returns a small daily summary:
 *   { lat, lng, updatedAt, days: [{ date, min, max, rainMm, symbol }], credit }
 * Days are calendar days in India time (IST, UTC+5:30); `symbol` is the MET symbol without _day/_night.
 *
 * MET Norway terms we follow: identifying User-Agent with a contact URL, coordinates rounded (2 decimals,
 * ~1 km – also makes the cache effective), honour `Expires` and revalidate with `If-Modified-Since`.
 * Caching: a small in-memory map per isolate (works everywhere, also on *.workers.dev where the Cache API
 * is a no-op) plus the Workers Cache API (shared per data centre on a custom domain). Fresh for at least
 * 30 min; stale copies are kept up to 6 h and served if MET is down.
 */
import { Hono, type Context } from "hono";

export const MET_URL = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
export const USER_AGENT = "Trippick/1.0 (+https://github.com/Moulidharan7/trip-planner)";
export const CREDIT = "Weather: MET Norway (CC BY 4.0)";
const MIN_FRESH_MS = 30 * 60_000;
const MAX_STALE_MS = 6 * 60 * 60_000;
const IST_OFFSET_MS = 330 * 60_000;
const DAYS = 5;
/** Generous box around India (incl. Andaman & Nicobar, Lakshadweep) – this is not a world weather proxy. */
const BOUNDS = { latMin: 5, latMax: 38, lngMin: 67, lngMax: 98 };
const MEMORY_MAX = 300;
const CACHE_PREFIX = "https://weather-cache.trippick.invalid/v1";

export interface WeatherDay {
  /** YYYY-MM-DD in IST */
  date: string;
  /** °C, rounded */
  min: number;
  max: number;
  /** precipitation in mm, one decimal */
  rainMm: number;
  /** MET symbol code without the _day/_night/_polartwilight suffix, e.g. "partlycloudy", "lightrain" */
  symbol: string;
}
export interface WeatherSummary {
  lat: number;
  lng: number;
  /** MET model run time (meta.updated_at) */
  updatedAt: string;
  days: WeatherDay[];
  credit: string;
}

/** The parts of a MET compact response we read. */
interface MetPeriod {
  summary?: { symbol_code?: string };
  details?: { precipitation_amount?: number };
}
interface MetEntry {
  time: string;
  data: {
    instant: { details: { air_temperature?: number } };
    next_1_hours?: MetPeriod;
    next_6_hours?: MetPeriod;
    next_12_hours?: MetPeriod;
  };
}
export interface MetResponse {
  properties: { meta?: { updated_at?: string }; timeseries: MetEntry[] };
}

/** Round to 2 decimals (MET asks for ≤4; 2 keeps cache keys few). */
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Parse optional ?alt= (metres above sea level, 0–9000) → rounded to 10 m; undefined when absent/invalid. */
export function parseAlt(alt: string | undefined): number | undefined {
  if (!alt || !/^\d{1,4}$/.test(alt)) return undefined;
  const n = Number(alt);
  return n <= 9000 ? Math.round(n / 10) * 10 : undefined;
}

/** Parse and validate ?lat=&lng=. Returns rounded coordinates or null. */
export function parseCoords(lat: string | undefined, lng: string | undefined): { lat: number; lng: number } | null {
  if (!lat || !lng || !/^-?\d{1,3}(\.\d+)?$/.test(lat) || !/^-?\d{1,3}(\.\d+)?$/.test(lng)) return null;
  const la = Number(lat);
  const lo = Number(lng);
  if (la < BOUNDS.latMin || la > BOUNDS.latMax || lo < BOUNDS.lngMin || lo > BOUNDS.lngMax) return null;
  return { lat: round2(la), lng: round2(lo) };
}

const istDate = (ms: number) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
const baseSymbol = (s: string) => s.replace(/_(day|night|polartwilight)$/, "");

/**
 * Turn MET's hourly/6-hourly timeseries into up to 5 IST calendar days, starting today (`now`).
 * Temperatures come from instant values; rain sums non-overlapping 1 h / 6 h periods (each period is
 * counted on the day of its midpoint); the symbol is the period covering early afternoon when present.
 */
export function summarise(met: MetResponse, now = Date.now()): WeatherDay[] {
  type Acc = { temps: number[]; rain: number; symbol?: string; symbolScore: number };
  const byDay = new Map<string, Acc>();
  const acc = (date: string) => {
    let a = byDay.get(date);
    if (!a) byDay.set(date, (a = { temps: [], rain: 0, symbolScore: Infinity }));
    return a;
  };
  let coveredUntil = 0;
  for (const e of met.properties.timeseries) {
    const t = Date.parse(e.time);
    if (!Number.isFinite(t)) continue;
    const { instant, next_1_hours: h1, next_6_hours: h6, next_12_hours: h12 } = e.data;
    const day = acc(istDate(t));
    const temp = instant.details.air_temperature;
    if (typeof temp === "number") day.temps.push(temp);

    // rain: hourly where available, 6-hourly after that – never double-count overlapping periods
    if (t >= coveredUntil) {
      const period = h1?.details?.precipitation_amount !== undefined ? { p: h1, hours: 1 } : h6 ? { p: h6, hours: 6 } : null;
      if (period) {
        const mid = t + (period.hours * 3_600_000) / 2;
        acc(istDate(mid)).rain += period.p.details?.precipitation_amount ?? 0;
        coveredUntil = t + period.hours * 3_600_000;
      }
    }

    // symbol: prefer a 6 h period, then 12 h, then 1 h, whose start is closest to 11:30 IST (06:00 UTC)
    const sym = h6?.summary?.symbol_code ?? h12?.summary?.symbol_code ?? h1?.summary?.symbol_code;
    if (sym) {
      const istHour = new Date(t + IST_OFFSET_MS).getUTCHours() + new Date(t + IST_OFFSET_MS).getUTCMinutes() / 60;
      const score = Math.abs(istHour - 11.5) + (h6 ? 0 : h12 ? 0.25 : 0.5);
      if (score < day.symbolScore) {
        day.symbol = baseSymbol(sym);
        day.symbolScore = score;
      }
    }
  }
  const today = istDate(now);
  return [...byDay.entries()]
    .filter(([date, a]) => date >= today && a.temps.length > 0 && a.symbol)
    // a nearly-finished "today" (fewer than 3 readings left) would show a misleading min/max
    .filter(([date, a]) => date !== today || a.temps.length >= 3)
    .sort(([x], [y]) => (x < y ? -1 : 1))
    .slice(0, DAYS)
    .map(([date, a]) => ({
      date,
      min: Math.round(Math.min(...a.temps)),
      max: Math.round(Math.max(...a.temps)),
      rainMm: Math.round(a.rain * 10) / 10,
      symbol: a.symbol!,
    }));
}

/** What we cache per rounded coordinate. */
interface Entry {
  summary: WeatherSummary;
  /** when the forecast should be refreshed (≥ 30 min after fetch) */
  freshUntil: number;
  /** Last-Modified from MET, for If-Modified-Since */
  lastModified?: string;
  storedAt: number;
}

/** Fresh-until time from MET's `Expires` header, but never sooner than 30 min. */
export function freshUntil(expires: string | null, now: number): number {
  const exp = expires ? Date.parse(expires) : NaN;
  return Math.max(Number.isFinite(exp) ? exp : 0, now + MIN_FRESH_MS);
}

export interface WeatherOptions {
  /** injected for tests */
  fetch?: typeof fetch;
  now?: () => number;
  /** Workers Cache API; pass null to disable (default: caches.default when available) */
  cache?: Cache | null;
}

type Outcome = { entry: Entry; source: "memory" | "cache" | "met" | "revalidated" | "stale" } | { error: number };

/** Build the weather sub-app (mount at /api/weather). */
export function weatherApp(opts: WeatherOptions = {}) {
  const memory = new Map<string, Entry>();
  const now = opts.now ?? Date.now;
  const doFetch = opts.fetch ?? ((input, init) => fetch(input, init));
  const getCache = (): Cache | null => {
    if (opts.cache !== undefined) return opts.cache;
    const g = globalThis as { caches?: { default?: Cache } };
    return g.caches?.default ?? null;
  };

  const remember = (key: string, entry: Entry) => {
    memory.delete(key);
    memory.set(key, entry);
    if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value!);
  };

  async function readCache(key: string): Promise<Entry | undefined> {
    const mem = memory.get(key);
    if (mem) return mem;
    const cache = getCache();
    if (!cache) return undefined;
    try {
      const hit = await cache.match(key);
      return hit ? ((await hit.json()) as Entry) : undefined;
    } catch {
      return undefined;
    }
  }

  async function writeCache(key: string, entry: Entry): Promise<void> {
    remember(key, entry);
    const cache = getCache();
    if (!cache) return;
    try {
      const res = new Response(JSON.stringify(entry), {
        headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${MAX_STALE_MS / 1000}` },
      });
      await cache.put(key, res);
    } catch {
      /* cache is best-effort */
    }
  }

  async function load(lat: number, lng: number, alt: number | undefined): Promise<Outcome> {
    const altQ = alt === undefined ? "" : `&altitude=${alt}`;
    const key = `${CACHE_PREFIX}?lat=${lat}&lng=${lng}${altQ}`;
    const t = now();
    const cached = await readCache(key);
    const usable = cached && t - cached.storedAt < MAX_STALE_MS ? cached : undefined;
    if (usable && t < usable.freshUntil) return { entry: usable, source: memory.has(key) ? "memory" : "cache" };

    let res: Response;
    try {
      res = await doFetch(`${MET_URL}?lat=${lat}&lon=${lng}${altQ}`, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          ...(usable?.lastModified ? { "If-Modified-Since": usable.lastModified } : {}),
        },
      });
    } catch {
      return usable ? { entry: usable, source: "stale" } : { error: 502 };
    }

    if (res.status === 304 && usable) {
      const entry = { ...usable, freshUntil: freshUntil(res.headers.get("Expires"), t), storedAt: t };
      await writeCache(key, entry);
      return { entry, source: "revalidated" };
    }
    if (res.status !== 200 && res.status !== 203) {
      return usable ? { entry: usable, source: "stale" } : { error: 502 };
    }
    let days: WeatherDay[];
    let updatedAt: string;
    try {
      const met = (await res.json()) as MetResponse;
      days = summarise(met, t);
      updatedAt = met.properties.meta?.updated_at ?? new Date(t).toISOString();
    } catch {
      return usable ? { entry: usable, source: "stale" } : { error: 502 };
    }
    if (days.length === 0) return usable ? { entry: usable, source: "stale" } : { error: 502 };
    const entry: Entry = {
      summary: { lat, lng, updatedAt, days, credit: CREDIT },
      freshUntil: freshUntil(res.headers.get("Expires"), t),
      lastModified: res.headers.get("Last-Modified") ?? undefined,
      storedAt: t,
    };
    await writeCache(key, entry);
    return { entry, source: "met" };
  }

  const app = new Hono();
  // Public, read-only data: any origin may read it (no cookies involved).
  app.use("*", async (c, next) => {
    await next();
    c.header("Access-Control-Allow-Origin", "*");
    c.header("X-Content-Type-Options", "nosniff");
  });
  const fail = (c: Context, status: 400 | 502, code: string, message: string) => {
    c.header("Cache-Control", "no-store");
    return c.json({ error: { code, message } }, status);
  };

  app.get("/", async (c) => {
    const coords = parseCoords(c.req.query("lat"), c.req.query("lng"));
    if (!coords) return fail(c, 400, "invalid", "lat and lng must be numbers inside India");
    const out = await load(coords.lat, coords.lng, parseAlt(c.req.query("alt")));
    if ("error" in out) return fail(c, 502, "upstream", "Weather is unavailable right now");
    const { entry, source } = out;
    // browsers may reuse the answer until the forecast is due for refresh (1–30 min)
    const maxAge = Math.max(60, Math.min(1800, Math.round((entry.freshUntil - now()) / 1000)));
    c.header("Cache-Control", source === "stale" ? "public, max-age=60" : `public, max-age=${maxAge}`);
    c.header("X-Weather-Source", source);
    return c.json(entry.summary);
  });
  return app;
}

/** Default instance used by the Worker. */
export const weather = weatherApp();
