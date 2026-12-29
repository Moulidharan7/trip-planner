import { describe, expect, it, vi } from "vitest";
import { CREDIT, MET_URL, USER_AGENT, freshUntil, parseAlt, parseCoords, summarise, weatherApp, type MetResponse } from "../src/weather";

const H = 3_600_000;
// 29 Dec 2026 00:00 UTC = 05:30 IST
const START = Date.parse("2026-12-29T00:00:00Z");

/** MET-like compact response: hourly for 60 h, then 6-hourly up to 8 days. Temperature follows the clock. */
function metFixture(opts: { rainPerHour?: number; start?: number } = {}): MetResponse {
  const start = opts.start ?? START;
  const rain = opts.rainPerHour ?? 0.5;
  const timeseries: MetResponse["properties"]["timeseries"] = [];
  const temp = (t: number) => {
    const istHour = new Date(t + 330 * 60_000).getUTCHours();
    return istHour >= 12 && istHour <= 16 ? 24 : istHour <= 6 ? 12 : 18;
  };
  for (let h = 0; h < 60; h++) {
    const t = start + h * H;
    timeseries.push({
      time: new Date(t).toISOString(),
      data: {
        instant: { details: { air_temperature: temp(t) } },
        next_1_hours: { summary: { symbol_code: "partlycloudy_day" }, details: { precipitation_amount: rain } },
        next_6_hours: { summary: { symbol_code: "lightrain" }, details: { precipitation_amount: rain * 6 } },
      },
    });
  }
  for (let h = 60; h < 8 * 24; h += 6) {
    const t = start + h * H;
    timeseries.push({
      time: new Date(t).toISOString(),
      data: {
        instant: { details: { air_temperature: temp(t) } },
        next_6_hours: { summary: { symbol_code: "cloudy" }, details: { precipitation_amount: rain * 6 } },
      },
    });
  }
  return { properties: { meta: { updated_at: "2026-12-29T00:10:00Z" }, timeseries } };
}

const metResponse = (body: unknown, headers: Record<string, string> = {}, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

/** Minimal in-memory stand-in for the Workers Cache API. */
function fakeCache() {
  const store = new Map<string, string>();
  return {
    store,
    cache: {
      match: async (key: string) => (store.has(key) ? new Response(store.get(key)) : undefined),
      put: async (key: string, res: Response) => void store.set(key, await res.text()),
    } as unknown as Cache,
  };
}

describe("parseCoords", () => {
  it("rounds to 2 decimals", () => {
    expect(parseCoords("12.4244", "75.7382")).toEqual({ lat: 12.42, lng: 75.74 });
  });
  it.each([
    [undefined, "75"],
    ["12", undefined],
    ["abc", "75"],
    ["12", "75e2"],
    ["51.5", "-0.12"], // London – outside India
    ["12", "120"],
  ])("rejects lat=%s lng=%s", (lat, lng) => {
    expect(parseCoords(lat, lng)).toBeNull();
  });
});

describe("parseAlt", () => {
  it("rounds to 10 m and ignores bad values", () => {
    expect(parseAlt("2054")).toBe(2050);
    expect(parseAlt("0")).toBe(0);
    expect(parseAlt(undefined)).toBeUndefined();
    expect(parseAlt("-5")).toBeUndefined();
    expect(parseAlt("1e3")).toBeUndefined();
    expect(parseAlt("9999")).toBeUndefined();
  });
});

describe("freshUntil", () => {
  it("uses Expires when later than 30 min", () => {
    expect(freshUntil(new Date(START + 2 * H).toUTCString(), START)).toBe(START + 2 * H);
  });
  it("never less than 30 min", () => {
    expect(freshUntil(new Date(START + 60_000).toUTCString(), START)).toBe(START + 30 * 60_000);
    expect(freshUntil(null, START)).toBe(START + 30 * 60_000);
  });
});

describe("summarise", () => {
  it("returns 5 IST days with min/max, rain and a daytime symbol", () => {
    const days = summarise(metFixture(), START);
    expect(days).toHaveLength(5);
    expect(days.map((d) => d.date)).toEqual(["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(days[1]).toMatchObject({ min: 12, max: 24, symbol: "lightrain" });
    // a full middle day has 24 h × 0.5 mm, whether counted hourly or 6-hourly
    expect(days[1]!.rainMm).toBe(12);
    expect(days[3]).toMatchObject({ rainMm: 12, symbol: "cloudy" });
  });

  it("strips _day/_night from symbols", () => {
    const met = metFixture();
    for (const e of met.properties.timeseries) delete e.data.next_6_hours;
    expect(summarise(met, START)[1]!.symbol).toBe("partlycloudy");
  });

  it("skips past days and a nearly finished today", () => {
    // 22:30 IST on 28 Dec → only 1 reading left that day
    const start = Date.parse("2026-12-28T17:00:00Z");
    const days = summarise(metFixture({ start }), start);
    expect(days[0]!.date).toBe("2026-12-29");
    expect(summarise(metFixture(), START + 3 * 24 * H)[0]!.date).toBe("2027-01-01");
  });

  it("handles an empty timeseries", () => {
    expect(summarise({ properties: { timeseries: [] } }, START)).toEqual([]);
  });
});

describe("GET /api/weather (mocked MET)", () => {
  const url = "http://x/?lat=12.4244&lng=75.7382";

  it("proxies MET with the required User-Agent and rounded coordinates", async () => {
    const fetchMock = vi.fn(async () => metResponse(metFixture(), { Expires: new Date(START + H).toUTCString() }));
    const app = weatherApp({ fetch: fetchMock, now: () => START, cache: null });
    const res = await app.request(url);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { lat: number; lng: number; days: unknown[]; credit: string; updatedAt: string };
    expect(body).toMatchObject({ lat: 12.42, lng: 75.74, credit: CREDIT, updatedAt: "2026-12-29T00:10:00Z" });
    expect(body.days).toHaveLength(5);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=1800");
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe(`${MET_URL}?lat=12.42&lon=75.74`);
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe(USER_AGENT);
    expect(USER_AGENT).toContain("https://github.com/Moulidharan7/trip-planner");
  });

  it("serves repeat requests from cache until fresh time passes, then revalidates with If-Modified-Since", async () => {
    let t = START;
    const lastModified = new Date(START - H).toUTCString();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(metResponse(metFixture(), { "Last-Modified": lastModified }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const app = weatherApp({ fetch: fetchMock, now: () => t, cache: null });

    await app.request(url);
    t += 10 * 60_000;
    const second = await app.request("http://x/?lat=12.42&lng=75.74");
    expect(second.headers.get("X-Weather-Source")).toBe("memory");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    t += 25 * 60_000; // 35 min after the first fetch → stale
    const third = await app.request(url);
    expect(third.status).toBe(200);
    expect(third.headers.get("X-Weather-Source")).toBe("revalidated");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const init = fetchMock.mock.calls[1]![1] as RequestInit;
    expect((init.headers as Record<string, string>)["If-Modified-Since"]).toBe(lastModified);
    expect(((await third.json()) as { days: unknown[] }).days).toHaveLength(5);
  });

  it("shares entries through the Cache API across isolates", async () => {
    const { cache, store } = fakeCache();
    const fetchMock = vi.fn(async () => metResponse(metFixture()));
    await weatherApp({ fetch: fetchMock, now: () => START, cache }).request(url);
    expect(store.size).toBe(1);
    const other = await weatherApp({ fetch: fetchMock, now: () => START + 60_000, cache }).request(url);
    expect(other.headers.get("X-Weather-Source")).toBe("cache");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("serves a stale copy when MET fails", async () => {
    let t = START;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(metResponse(metFixture()))
      .mockResolvedValueOnce(metResponse({ error: "busy" }, {}, 429))
      .mockRejectedValueOnce(new Error("network"));
    const app = weatherApp({ fetch: fetchMock, now: () => t, cache: null });
    await app.request(url);
    t += H;
    const a = await app.request(url);
    expect(a.status).toBe(200);
    expect(a.headers.get("X-Weather-Source")).toBe("stale");
    const b = await app.request(url);
    expect(b.status).toBe(200);
  });

  it("returns 502 when MET is down and nothing is cached", async () => {
    const app = weatherApp({ fetch: vi.fn(async () => metResponse({}, {}, 500)), now: () => START, cache: null });
    const res = await app.request(url);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: { code: "upstream", message: "Weather is unavailable right now" } });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 502 on a malformed MET body", async () => {
    const app = weatherApp({ fetch: vi.fn(async () => new Response("<html>", { status: 200 })), now: () => START, cache: null });
    expect((await app.request(url)).status).toBe(502);
  });

  it("passes altitude to MET and caches per altitude", async () => {
    const fetchMock = vi.fn(async () => metResponse(metFixture()));
    const app = weatherApp({ fetch: fetchMock, now: () => START, cache: null });
    await app.request(`${url}&alt=2054`);
    await app.request(`${url}&alt=2050`);
    await app.request(url);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(`${MET_URL}?lat=12.42&lon=75.74&altitude=2050`);
    expect((fetchMock.mock.calls[1] as unknown as [string])[0]).toBe(`${MET_URL}?lat=12.42&lon=75.74`);
  });

  it("rejects bad coordinates without calling MET", async () => {
    const fetchMock = vi.fn();
    const app = weatherApp({ fetch: fetchMock, now: () => START, cache: null });
    const res = await app.request("http://x/?lat=51.5&lng=-0.12");
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("mounted in the Worker", () => {
  it("answers /api/weather with weather headers (not the /api no-store default)", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => metResponse(metFixture({ start: Date.now() - H }))) as typeof fetch;
    try {
      const { default: worker } = await import("../src/index");
      const env = { ALLOWED_ORIGINS: "", DB: {}, ASSETS: {} } as never;
      const res = await worker.fetch(new Request("http://x/api/weather?lat=12.42&lng=75.74"), env, {} as ExecutionContext);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toMatch(/^public, max-age=/);
    } finally {
      globalThis.fetch = original;
    }
  });
});
