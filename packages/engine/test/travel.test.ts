import { describe, expect, it } from "vitest";
import type { City, Destination } from "@kc/schema";
import { dayCostForHours, estimateTravel, haversineKm, rank, travelOptions } from "../src/index.ts";
import { withRoads, type Origin } from "../src/travel.ts";
import { dest, loadBundle, q } from "./helpers.ts";

const data = loadBundle();
const city = (id: string): City => data.cities.find((c) => c.id === id)!;
const place = (id: string) => data.destinations.find((d) => d.id === id)!;

describe("haversineKm", () => {
  it("Delhi–Mumbai is ~1,150 km", () => {
    expect(haversineKm(city("delhi"), city("mumbai"))).toBeGreaterThan(1100);
    expect(haversineKm(city("delhi"), city("mumbai"))).toBeLessThan(1200);
  });
});

describe("road calibration (±25% of real drive times)", () => {
  const anchors: [string, string, number][] = [
    ["bengaluru", "coorg", 5.5],
    ["bengaluru", "ooty", 7],
    ["bengaluru", "chikmagalur", 5],
    ["mumbai", "lonavala", 2],
    ["pune", "mahabaleshwar", 3],
    ["delhi", "shimla", 7.5],
    ["delhi", "manali", 12],
    ["delhi", "nainital", 7],
    ["delhi", "rishikesh", 5.5],
    ["chennai", "yercaud", 5.5],
    ["kolkata", "darjeeling", 13],
    ["hyderabad", "araku", 12],
  ];
  it.each(anchors)("%s → %s ≈ %s h", (from, to, real) => {
    const e = estimateTravel(city(from), place(to), "road")!;
    expect(e.hours).toBeGreaterThanOrEqual(real * 0.75);
    expect(e.hours).toBeLessThanOrEqual(real * 1.25);
    expect(e.km).toBeGreaterThan(0);
  });
});

describe("dayCostForHours", () => {
  it.each([
    [2, 0.25],
    [3, 0.25],
    [4.5, 0.5],
    [6, 0.5],
    [8, 1],
    [11, 1],
    [12, 1.5],
    [23, 2.5],
  ])("%s h → %s day", (h, dc) => expect(dayCostForHours(h)).toBe(dc));
});

describe("estimateTravel", () => {
  const blr = city("bengaluru");

  it("road overnight for 7–12 h legs only when overnightOK", () => {
    const d = place("kodaikanal");
    const night = estimateTravel(blr, d, "road")!;
    expect(night.overnight).toBe(true);
    expect(night.dayCost).toBe(0.25);
    const day = estimateTravel(blr, d, "road", { overnightOK: false })!;
    expect(day.overnight).toBe(false);
    expect(day.dayCost).toBe(1);
  });

  it("short legs are never overnight", () => {
    const e = estimateTravel(city("mumbai"), place("lonavala"), "road")!;
    expect(e.overnight).toBe(false);
    expect(e.dayCost).toBe(0.25);
  });

  it("train needs a railhead and > 150 km straight distance", () => {
    expect(estimateTravel(city("mumbai"), place("lonavala"), "train")).toBeUndefined(); // too close
    expect(estimateTravel(city("delhi"), place("ladakh"), "train")).toBeUndefined(); // no railhead
    const t = estimateTravel(city("kolkata"), place("darjeeling"), "train")!;
    expect(t.overnight).toBe(true);
    // overnight 0.25; remote 0.5 is NOT added – the railhead drive already covers the transfer
    expect(t.dayCost).toBe(0.25);
    // remote ≥ 1 (permits/acclimatisation) still counts: Spiti by train via Chandigarh is not offered, Tawang by flight is
    const tawang = estimateTravel(city("kolkata"), place("tawang"), "flight")!;
    expect(tawang.dayCost).toBeGreaterThanOrEqual(1 + 1);
  });

  it("train hours follow (rail km × 1.2)/55 + 1 h + railhead drive; the train stops ~25 km per drive hour short", () => {
    const d = dest({ lat: 17.0, lng: 75.8, railhead: { code: "X", name: "X Jn", driveHours: 2 } });
    const railKm = haversineKm(blr, d) - 2 * 25;
    const e = estimateTravel(blr, d, "train")!;
    expect(Math.abs(e.hours - ((railKm * 1.2) / 55 + 1 + 2))).toBeLessThanOrEqual(0.25);
  });

  it("Kolkata → Darjeeling by train ≈ 10 h to NJP + 3 h drive (overnight)", () => {
    const t = estimateTravel(city("kolkata"), place("darjeeling"), "train")!;
    expect(t.overnight).toBe(true);
    expect(t.hours).toBeGreaterThanOrEqual(12);
    expect(t.hours).toBeLessThanOrEqual(14);
  });

  it("flight needs an airport, > 600 km and a different airport", () => {
    expect(estimateTravel(blr, place("coorg"), "flight")).toBeUndefined(); // < 600 km
    const f = estimateTravel(city("delhi"), place("kodaikanal"), "flight")!;
    expect(f.mode).toBe("flight");
    expect(f.overnight).toBe(false);
    const same = dest({ lat: 28.0, lng: 77.0, airport: { code: "BLR", name: "Same", driveHours: 1 } });
    expect(estimateTravel({ lat: 13, lng: 77.6, airport: "BLR" }, same, "flight")).toBeUndefined();
  });

  it("adds remote days for train/flight but not road", () => {
    const d = dest({ lat: 22, lng: 77, remote: 1, airport: { code: "ZZZ", name: "Z", driveHours: 1 } });
    const road = estimateTravel(blr, d, "road")!;
    const flight = estimateTravel(blr, d, "flight")!;
    expect(flight.dayCost).toBe(dayCostForHours(flight.hours) + 1);
    expect(road.dayCost).toBe(road.overnight ? 0.25 : dayCostForHours(road.hours));
  });

  it("no road to islands", () => {
    const d = dest({ state: "AN", lat: 11.67, lng: 92.74, airport: { code: "IXZ", name: "Port Blair", driveHours: 0.5 } });
    expect(estimateTravel(city("chennai"), d, "road")).toBeUndefined();
    expect(estimateTravel(city("chennai"), d, "flight")).toBeDefined();
  });

  it("roads to the NE go round Bangladesh (via Siliguri)", () => {
    const e = estimateTravel(city("kolkata"), place("shillong"), "road")!;
    expect(e.km).toBeGreaterThan(1000);
    expect(e.hours).toBeGreaterThan(15);
  });
});

describe("travelOptions", () => {
  it("sorted by dayCost then hours and limited to allowed modes", () => {
    const opts = travelOptions(city("delhi"), place("manali"), ["road", "train", "flight"]);
    expect(opts.length).toBeGreaterThan(1);
    for (let i = 1; i < opts.length; i++) {
      const [a, b] = [opts[i - 1]!, opts[i]!];
      expect(a.dayCost < b.dayCost || (a.dayCost === b.dayCost && a.hours <= b.hours)).toBe(true);
    }
    expect(travelOptions(city("delhi"), place("manali"), ["train"]).every((o) => o.mode === "train")).toBe(true);
  });
});

describe("precomputed road table", () => {
  const half = (h: number) => Math.max(0.5, Math.round(h * 2) / 2);
  const road = (from: Origin, d: Destination) => estimateTravel(withRoads(from, data), d, "road")!;

  it("a curated city uses its own table row", () => {
    const [km, hours] = data.roads!.bengaluru!.coorg!;
    const e = road(city("bengaluru"), place("coorg"));
    expect(e.km).toBe(km);
    expect(e.hours).toBe(half(hours));
  });

  // real door-to-door drive times; the table should land within ±25 %
  const anchors: [string, string, number][] = [
    ["bengaluru", "coorg", 5.75],
    ["bengaluru", "ooty", 7],
    ["chennai", "pondicherry", 3.25],
    ["chennai", "yercaud", 6],
    ["mumbai", "lonavala", 2.25],
    ["pune", "mahabaleshwar", 3],
    ["delhi", "shimla", 7.5],
    ["delhi", "manali", 12.5],
    ["delhi", "rishikesh", 5.5],
    ["kolkata", "darjeeling", 13],
    ["hyderabad", "srisailam", 5],
    ["ahmedabad", "udaipur", 4.75],
  ];
  it.each(anchors)("%s → %s ≈ %s h", (from, to, real) => {
    const e = road(city(from), place(to));
    expect(e.hours).toBeGreaterThanOrEqual(real * 0.75);
    expect(e.hours).toBeLessThanOrEqual(real * 1.25);
  });

  it("NE trips go round Bangladesh (via the Siliguri corridor)", () => {
    const e = road(city("kolkata"), place("shillong"));
    expect(e.km).toBeGreaterThan(1000);
    expect(e.hours).toBeGreaterThan(15);
  });

  it("rank uses the table for a city origin", () => {
    const r = rank(q("bengaluru", { days: 3, modes: ["road"] }), data).find((x) => x.id === "coorg")!;
    expect(r.travel.km).toBe(data.roads!.bengaluru!.coorg![0]);
  });

  // synthetic bundle: city A with a 300 km / 6 h leg to the test destination (≈200 km straight)
  const A: City = { id: "a", name: "A", state: "KA", lat: 13.0, lng: 77.6, airport: "AAA", metro: false, aliases: [] };
  const D = dest();
  const synth = { cities: [A], roads: { a: { test: [300, 6] as [number, number] } } };

  it("a GPS/town point scales the nearest city's leg by the straight-line ratio", () => {
    const p = { lat: 13.05, lng: 77.3 }; // ≈30 km from A, towards the destination
    const origin = withRoads(p, synth);
    expect(origin.roads).toHaveLength(1);
    const r = haversineKm(p, D) / haversineKm(A, D);
    const e = estimateTravel(origin, D, "road")!;
    expect(e.km).toBe(Math.round(300 * r));
    expect(e.hours).toBe(half(6 * r));
    expect(e.km).toBeLessThan(300);
  });

  it("falls back to the straight-line estimate when the pair or a nearby city is missing", () => {
    const plain = estimateTravel(A, D, "road")!;
    // pair missing from the table
    expect(estimateTravel(withRoads(A, { cities: [A], roads: { a: {} } }), D, "road")).toEqual(plain);
    // no table in the bundle
    expect(withRoads(A, { cities: [A] })).toEqual(A);
    // point > 250 km from every curated city: nothing to borrow
    const far = { lat: 18, lng: 80 };
    expect(withRoads(far, synth).roads).toBeUndefined();
    expect(estimateTravel(withRoads(far, synth), D, "road")).toEqual(estimateTravel(far, D, "road"));
    // base leg too short to scale from (< 30 km straight)
    const near = dest({ lat: 13.1, lng: 77.7 });
    const nearSynth = { cities: [A], roads: { a: { test: [25, 1] as [number, number] } } };
    const p = { lat: 13.3, lng: 77.6 };
    expect(estimateTravel(withRoads(p, nearSynth), near, "road")).toEqual(estimateTravel(p, near, "road"));
  });

  it("a point beyond the destination (farther from the city than either trip) is not scaled from it", () => {
    const d2 = dest({ lat: 13.0, lng: 76.8 }); // ≈87 km west of A
    const p = { lat: 13.0, lng: 75.9 }; // ≈185 km from A, ≈97 km from d2, on the far side
    const s2 = { cities: [A], roads: { a: { test: [120, 2.5] as [number, number] } } };
    expect(withRoads(p, s2).roads).toHaveLength(1);
    expect(estimateTravel(withRoads(p, s2), d2, "road")).toEqual(estimateTravel(p, d2, "road"));
  });

  it("GPS points borrow from up to 3 nearby cities, nearest first", () => {
    const o = withRoads({ lat: 12.9, lng: 77.5 }, data);
    expect(o.roads!.length).toBeGreaterThanOrEqual(1);
    expect(o.roads!.length).toBeLessThanOrEqual(3);
    expect(o.roads![0]!.row).toBe(data.roads!.bengaluru);
  });
});
