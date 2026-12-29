import { describe, expect, it } from "vitest";
import type { City } from "@kc/schema";
import { dayCostForHours, estimateTravel, haversineKm, travelOptions } from "../src/index.ts";
import { dest, loadBundle } from "./helpers.ts";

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

  it("train hours follow (km × 1.2)/55 + 1 h + railhead drive", () => {
    const d = dest({ lat: 17.0, lng: 75.8, railhead: { code: "X", name: "X Jn", driveHours: 2 } });
    const straight = haversineKm(blr, d);
    const e = estimateTravel(blr, d, "train")!;
    expect(Math.abs(e.hours - ((straight * 1.2) / 55 + 1 + 2))).toBeLessThanOrEqual(0.25);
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
