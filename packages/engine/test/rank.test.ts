import { describe, expect, it } from "vitest";
import type { DataBundle, Destination, Msg, Query, TravelEstimate } from "@kc/schema";
import { buildItinerary, ENGINE_MESSAGES_EN, explain, formatMsg, rank } from "../src/index.ts";
import { comfortHours, travelEfficiency } from "../src/rank.ts";
import { dest, loadBundle, q } from "./helpers.ts";

const real = loadBundle();
const cities = real.cities;
/** Bundle with only the given destinations (real cities). */
const bundle = (...destinations: Destination[]): DataBundle => ({ version: "test", destinations, cities, holidays: [] });
const codes = (ms: Msg[]) => ms.map((m) => m.code);

// ~200 km from Bengaluru, like Chikmagalur
const near = dest({ id: "near", lat: 13.32, lng: 75.77 });

describe("hard filters", () => {
  it("landscape mismatch is excluded but explained", () => {
    const b = bundle(near, dest({ id: "sea", cat: ["beach"], lat: 14.0, lng: 74.5 }));
    const query = q("bengaluru", { landscapes: ["beach"] });
    expect(rank(query, b).map((r) => r.id)).toEqual(["sea"]);
    const why = explain(query, b, "near")!;
    expect(why.excluded?.code).toBe("excl.landscape");
    const all = rank(query, b, { includeExcluded: true });
    expect(all.map((r) => r.id)).toEqual(["sea", "near"]); // excluded listed last
  });

  it("distance radius (maxKm) keeps only places within range, measured from the exact start point", () => {
    const b = bundle(near, dest({ id: "close", lat: 13.37, lng: 77.68 })); // Nandi Hills area, ~50 km
    const query = q("bengaluru", { maxKm: 100 });
    expect(rank(query, b).map((r) => r.id)).toEqual(["close"]);
    const why = explain(query, b, "near")!;
    expect(why.excluded?.code).toBe("excl.tooFar");
    expect(why.excluded?.params).toMatchObject({ max: 100 });
    expect(formatMsg(why.excluded!)).toMatch(/^\d+ km away – outside your 100 km range$/);
    // no radius = no distance filter
    expect(rank(q("bengaluru"), b).map((r) => r.id).sort()).toEqual(["close", "near"]);
    // a start point next to "near" brings it into range
    const fromNear = q("bengaluru", { maxKm: 50, originPoint: { lat: 13.3, lng: 75.8 } });
    expect(rank(fromNear, b).map((r) => r.id)).toEqual(["near"]);
  });

  it("not enough days → excl.days with min/have", () => {
    const far = dest({ id: "far", days: [4, 6], lat: 15.5, lng: 74.0 });
    const r = explain(q("bengaluru", { days: 3 }), bundle(far), "far")!;
    expect(r.excluded).toEqual({ code: "excl.days", params: { min: 4, have: r.daysThere } });
    expect(formatMsg(r.excluded!)).toMatch(/^Needs 4 days, you'd have [\d.]+$/);
  });

  it("hard closure in the travel month", () => {
    const shut = dest({ id: "shut", closures: [{ months: [1], reason: "Pass closed", hard: true }] });
    const r = explain(q("bengaluru", { month: 1 }), bundle(shut), "shut")!;
    expect(r.excluded?.code).toBe("excl.closed");
    expect(r.excluded?.params).toMatchObject({ month: "Jan", monthNum: 1, reason: "Pass closed" });
    expect(explain(q("bengaluru", { month: 3 }), bundle(shut), "shut")!.excluded).toBeUndefined();
  });

  it("soft closure only warns", () => {
    const part = dest({ id: "part", closures: [{ months: [1], reason: "Boating shut", hard: false }] });
    const r = explain(q("bengaluru", { month: 1 }), bundle(part), "part")!;
    expect(r.excluded).toBeUndefined();
    expect(codes(r.warnings)).toContain("warn.closure.soft");
  });

  it("kids/seniors exclude > 3,000 m and warn above 2,500 m", () => {
    const high = dest({ id: "high", stayAltitudeM: 3500 });
    const mid = dest({ id: "mid", stayAltitudeM: 2700 });
    const b = bundle(high, mid);
    expect(explain(q("bengaluru", { kids: true }), b, "high")!.excluded?.code).toBe("excl.altitude");
    expect(explain(q("bengaluru", { seniors: true }), b, "high")!.excluded?.code).toBe("excl.altitude");
    expect(explain(q("bengaluru"), b, "high")!.excluded).toBeUndefined();
    expect(codes(explain(q("bengaluru"), b, "high")!.warnings)).toContain("warn.altitudeAcclimatise");
    const m = explain(q("bengaluru", { kids: true }), b, "mid")!;
    expect(m.excluded).toBeUndefined();
    expect(codes(m.warnings)).toContain("warn.altitude");
  });

  it("budget tier above the limit", () => {
    const lux = dest({ id: "lux", budget: 3 });
    expect(explain(q("bengaluru", { budget: 2 }), bundle(lux), "lux")!.excluded?.code).toBe("excl.budget");
    expect(explain(q("bengaluru", { budget: 3 }), bundle(lux), "lux")!.excluded).toBeUndefined();
  });

  it("no allowed travel mode", () => {
    const r = explain(q("bengaluru", { modes: ["flight"] }), bundle(near), "near")!;
    expect(r.excluded?.code).toBe("excl.noMode");
    expect(r.options).toEqual([]);
  });

  it("every failed filter is listed (first as excluded, others as warnings)", () => {
    const bad = dest({ id: "bad", budget: 3, cat: ["desert"] });
    const r = explain(q("bengaluru", { budget: 1, landscapes: ["beach"] }), bundle(bad), "bad")!;
    expect(r.excluded?.code).toBe("excl.landscape");
    expect(codes(r.warnings)).toContain("excl.budget");
  });
});

describe("scoring", () => {
  it("scores are 0–100 integers, sorted best first", () => {
    const res = rank(q("delhi", { days: 5, month: 10 }), real, { includeExcluded: true });
    expect(res.length).toBe(real.destinations.length);
    for (const r of res) {
      expect(Number.isInteger(r.score)).toBe(true);
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
    }
    const kept = res.filter((r) => !r.excluded);
    for (let i = 1; i < kept.length; i++) expect(kept[i - 1]!.score).toBeGreaterThanOrEqual(kept[i]!.score);
  });

  it("best month beats off season", () => {
    const b = bundle(dest({ id: "a", best: [1] }), dest({ id: "b", best: [6] }));
    const [first] = rank(q("bengaluru", { month: 1 }), b);
    expect(first!.id).toBe("a");
    expect(codes(first!.reasons)).toContain("reason.season.best");
    expect(codes(explain(q("bengaluru", { month: 1 }), b, "b")!.warnings)).toContain("warn.offSeason");
  });

  it("highlight month adds a reason with the curated text", () => {
    const d = dest({ id: "h", best: [7], highlights: [{ months: [7], tag: "waterfalls", text: "Falls in full flow" }] });
    const r = explain(q("bengaluru", { month: 7 }), bundle(d), "h")!;
    expect(r.reasons).toContainEqual({ code: "reason.highlight", params: { text: "Falls in full flow" } });
  });

  it("group fit drives the score; kids/seniors averaged in", () => {
    const fam = dest({ id: "fam", fit: { family: 5, friends: 1, couple: 3, solo: 1, kids: 5, seniors: 5 } });
    const gang = dest({ id: "gang", fit: { family: 1, friends: 5, couple: 3, solo: 5, kids: 1, seniors: 1 } });
    const b = bundle(fam, gang);
    expect(rank(q("bengaluru", { group: "family" }), b)[0]!.id).toBe("fam");
    expect(rank(q("bengaluru", { group: "friends" }), b)[0]!.id).toBe("gang");
    const kids = explain(q("bengaluru", { group: "friends", kids: true }), b, "gang")!;
    expect(codes(kids.warnings)).toContain("warn.kids");
  });

  it("peak month lowers the score; long weekend near a metro lowers more", () => {
    const d = dest({ id: "p", peak: [1] });
    const b = bundle(d);
    const normal = explain(q("bengaluru", { month: 1 }), b, "p")!;
    const offPeak = explain(q("bengaluru", { month: 1 }), bundle(dest({ id: "p", peak: [] })), "p")!;
    const lw = explain(q("bengaluru", { month: 1, longWeekend: true }), b, "p")!;
    expect(offPeak.score).toBeGreaterThan(normal.score);
    expect(lw.score).toBeLessThan(normal.score);
    expect(codes(normal.warnings)).toContain("warn.peak");
    expect(codes(lw.warnings)).toContain("warn.longWeekendCrowd");
  });

  it("hidden gems favours places with few peak months", () => {
    const busy = dest({ id: "busy", peak: [10, 11, 12, 1, 4, 5] });
    const quiet = dest({ id: "quiet", peak: [5] });
    const b = bundle(busy, quiet);
    const res = rank(q("bengaluru", { month: 2, hiddenGems: true }), b);
    expect(res[0]!.id).toBe("quiet");
    expect(codes(res[0]!.reasons)).toContain("reason.hiddenGem");
    const gap = (r: typeof res) => r.find((x) => x.id === "quiet")!.score - r.find((x) => x.id === "busy")!.score;
    expect(gap(res)).toBeGreaterThan(gap(rank(q("bengaluru", { month: 2 }), b)));
  });

  it("interest match, with an off-season warning for seasonal interests", () => {
    const snowy = dest({ id: "snowy", interests: ["snow"], highlights: [{ months: [12, 1], tag: "snow", text: "Snowfall" }] });
    const plain = dest({ id: "plain", interests: ["relax"] });
    const b = bundle(snowy, plain);
    expect(rank(q("bengaluru", { month: 1, interests: ["snow"] }), b)[0]!.id).toBe("snowy");
    const jun = explain(q("bengaluru", { month: 6, interests: ["snow"] }), b, "snowy")!;
    expect(codes(jun.warnings)).toContain("warn.interestSeason.snow");
  });

  it("too many days for a small place warns and lowers utilisation", () => {
    const small = dest({ id: "small", days: [1, 2] });
    const big = dest({ id: "big", days: [6, 9] });
    const b = bundle(small, big);
    const r = explain(q("bengaluru", { days: 10 }), b, "small")!;
    expect(codes(r.warnings)).toContain("warn.tooLong");
    expect(rank(q("bengaluru", { days: 10 }), b)[0]!.id).toBe("big");
  });

  it("daysThere = days − 2 × dayCost of the best option", () => {
    const r = explain(q("bengaluru", { days: 4 }), bundle(near), "near")!;
    expect(r.travel).toEqual(r.options[0]);
    expect(r.daysThere).toBe(4 - 2 * r.travel.dayCost);
  });

  it("originPoint overrides the city position", () => {
    const query = q("delhi", { originPoint: { lat: 13.0, lng: 77.6 } });
    const r = explain(query, bundle(near), "near")!;
    expect(r.travel.hours).toBeLessThan(8);
  });

  it("unknown origin → no results; unknown destination → undefined", () => {
    expect(rank(q("atlantis"), real)).toEqual([]);
    expect(explain(q("delhi"), real, "nowhere")).toBeUndefined();
  });

  it("reasons are capped at 5", () => {
    for (const r of rank(q("bengaluru", { interests: ["relax", "waterfalls", "food"] }), real)) {
      expect(r.reasons.length).toBeLessThanOrEqual(5);
    }
  });
});

describe("travel tuning knobs", () => {
  const leg = (over: Partial<TravelEstimate>): TravelEstimate => ({ mode: "road", hours: 4, km: 250, overnight: false, dayCost: 0.5, ...over });
  const fam = { group: "family", kids: false, seniors: false } as const;
  const eff = (days: number, t: TravelEstimate, who: Pick<Query, "group" | "kids" | "seniors"> = fam) => travelEfficiency({ days, ...who }, t);

  it("longer journeys always cost more, and much more beyond the comfort budget", () => {
    for (const days of [2, 3, 5, 10]) {
      const hrs = [2, 4, 6, 8, 10];
      const effs = hrs.map((hours) => eff(days, leg({ hours, dayCost: 0.5 })));
      for (let i = 1; i < effs.length; i++) expect(effs[i]!).toBeLessThan(effs[i - 1]!);
    }
    expect(comfortHours(2)).toBe(5);
    expect(comfortHours(3)).toBe(7);
    // 8 h vs 6 h costs more on a weekend than on a 10-day trip
    const drop = (days: number) => eff(days, leg({ hours: 6 })) - eff(days, leg({ hours: 8 }));
    expect(drop(2)).toBeGreaterThan(2 * drop(10));
  });

  it("a night train beats a night bus of the same hours; families feel it more than friends", () => {
    const train = leg({ mode: "train", hours: 9, overnight: true, dayCost: 0.25 });
    const bus = leg({ mode: "road", hours: 9, overnight: true, dayCost: 0.25 });
    expect(eff(3, train)).toBeGreaterThan(eff(3, bus));
    expect(eff(3, train, { group: "friends", kids: false, seniors: false })).toBeGreaterThan(eff(3, train));
  });

  it("only one night's worth of train hours is discounted", () => {
    const t10 = eff(10, leg({ mode: "train", hours: 10, overnight: true, dayCost: 0.25 }));
    const t14 = eff(10, leg({ mode: "train", hours: 14, overnight: true, dayCost: 0.25 }));
    const r10 = eff(10, leg({ hours: 10, dayCost: 1 }));
    const r14 = eff(10, leg({ hours: 14, dayCost: 1 }));
    expect(t10 - t14).toBeCloseTo(r10 - r14, 5); // the 4 extra hours count in full
  });

  it("a night on board and a flight hurt a weekend far more than a long trip", () => {
    const night = leg({ mode: "train", hours: 8, overnight: true, dayCost: 0.25 });
    const flight = leg({ mode: "flight", hours: 5, dayCost: 0.5 });
    const drive = leg({ hours: 4, dayCost: 0.5 });
    expect(eff(2, night)).toBeLessThan(eff(2, drive));
    expect(eff(2, flight)).toBeLessThan(eff(2, night));
    expect(eff(10, flight)).toBeGreaterThan(eff(4, flight));
    expect(eff(2, flight)).toBeGreaterThanOrEqual(-2);
  });

  it("the least tiring option for this trip is the best option", () => {
    // ~9 h by road or a night train to Thrissur-like distance: the berth wins on a 3-day family trip
    const far = dest({ id: "far", lat: 10.3, lng: 76.3, railhead: { code: "X", name: "X Jn", driveHours: 1 } });
    const r = explain(q("bengaluru", { days: 3, group: "family" }), bundle(far), "far")!;
    expect(r.travel).toEqual(r.options[0]);
    for (const o of r.options) expect(travelEfficiency(q("bengaluru", { days: 3 }), r.travel)).toBeGreaterThanOrEqual(travelEfficiency(q("bengaluru", { days: 3 }), o));
  });

  it("a journey beyond the comfort budget warns even when it runs overnight", () => {
    const far = dest({ id: "far", lat: 10.3, lng: 76.3 }); // road only, ~9 h overnight
    const weekend = explain(q("bengaluru", { days: 2, modes: ["road"] }), bundle(far), "far")!;
    const week = explain(q("bengaluru", { days: 7, modes: ["road"] }), bundle(far), "far")!;
    expect(codes(weekend.warnings)).toContain("warn.longTravel");
    expect(codes(week.warnings)).not.toContain("warn.longTravel");
  });

  it("peak crowds are a moderate penalty, not a knockout (≤ 5 points)", () => {
    const peak = explain(q("bengaluru", { month: 1 }), bundle(dest({ id: "p", peak: [1] })), "p")!;
    const quiet = explain(q("bengaluru", { month: 1 }), bundle(dest({ id: "p", peak: [] })), "p")!;
    expect(quiet.score - peak.score).toBeGreaterThan(0);
    expect(quiet.score - peak.score).toBeLessThanOrEqual(5);
  });

  it("on a week-long trip a place that fills the week beats a one-day stop next door", () => {
    const stop = dest({ id: "stop", days: [1, 1], lat: 13.37, lng: 77.68 }); // Nandi Hills-like, ~1.5 h
    const big = dest({ id: "big", days: [4, 6], lat: 11.6, lng: 76.0 }); // ~5 h away
    expect(rank(q("bengaluru", { days: 7 }), bundle(stop, big))[0]!.id).toBe("big");
    expect(rank(q("bengaluru", { days: 2 }), bundle(stop, big))[0]!.id).toBe("stop");
  });
});

describe("messages", () => {
  it("every emitted code has an English template", () => {
    const seen = new Set<string>();
    const queries: Query[] = [];
    for (const origin of ["bengaluru", "delhi", "kolkata", "mumbai", "chennai", "guwahati"])
      for (const month of [1, 4, 7, 10] as const)
        for (const days of [1, 3, 7, 12])
          queries.push(
            q(origin, {
              month,
              days,
              group: (["family", "friends", "couple", "solo"] as const)[days % 4]!,
              kids: days === 3,
              seniors: days === 7,
              interests: ["snow", "waterfalls", "wildlife", "beach", "pilgrimage"],
              longWeekend: days === 3,
              hiddenGems: days === 7,
              budget: days === 12 ? 1 : undefined,
              landscapes: days === 1 ? ["beach"] : [],
              overnightOK: month !== 4,
            }),
          );
    for (const query of queries) {
      for (const r of rank(query, real, { includeExcluded: true })) {
        for (const m of [...r.reasons, ...r.warnings, ...(r.excluded ? [r.excluded] : [])]) seen.add(m.code);
        const d = real.destinations.find((x) => x.id === r.id)!;
        for (const pace of ["relaxed", "packed"] as const)
          for (const day of buildItinerary(d, r, query.days, pace)) {
            seen.add(day.title.code);
            for (const it of day.items) if (it.kind !== "place") seen.add(it.text);
          }
      }
    }
    const missing = [...seen].filter((c) => !(c in ENGINE_MESSAGES_EN));
    expect(missing).toEqual([]);
    expect(seen.size).toBeGreaterThan(30);
  });

  it("formatMsg fills params and leaves unknown ones", () => {
    expect(formatMsg({ code: "reason.season.best", params: { month: "Jan" } })).toBe("Great time to visit in Jan");
    expect(formatMsg({ code: "warn.altitude", params: { m: 3200 } })).toBe("High altitude (3200 m) – not ideal for kids or seniors");
    expect(formatMsg({ code: "no.such.code" })).toBe("no.such.code");
  });
});

describe("performance", () => {
  it("ranks 500 destinations in < 20 ms", () => {
    const many: Destination[] = Array.from({ length: 500 }, (_, i) => {
      const d = real.destinations[i % real.destinations.length]!;
      return { ...d, id: `${d.id}-${i}`, lat: d.lat + ((i % 7) - 3) * 0.05, lng: d.lng + ((i % 5) - 2) * 0.05 };
    });
    const b = bundle(...many);
    const query = q("bengaluru", { days: 4, longWeekend: true, interests: ["snow", "relax"] });
    rank(query, b); // warm up (JIT + near-metro cache)
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      rank(query, b, { includeExcluded: true });
      best = Math.min(best, performance.now() - t);
    }
    expect(best).toBeLessThan(20);
  });
});
