import { describe, expect, it } from "vitest";
import type { TravelEstimate } from "@kc/schema";
import { buildItinerary } from "../src/index.ts";
import { dest } from "./helpers.ts";

const travel = (over: Partial<TravelEstimate> = {}): TravelEstimate => ({ mode: "road", hours: 5, km: 280, overnight: false, dayCost: 0.5, ...over });
const res = (t: TravelEstimate, days: number) => ({ travel: t, daysThere: days - 2 * t.dayCost });
const places = (items: { kind: string; text: string }[]) => items.filter((i) => i.kind === "place").map((i) => i.text);

const d = dest({
  places: [
    { name: "Falls A", type: "Waterfall", desc: "x waterfall" },
    { name: "Falls B", type: "Waterfall", desc: "x waterfall" },
    { name: "View C", type: "Viewpoint", desc: "x viewpoint" },
    { name: "Temple D", type: "Temple", desc: "x temple" },
    { name: "Lake E", type: "Lake", desc: "x lake" },
    { name: "Fort F", type: "Fort", desc: "x fort" },
    { name: "Market G", type: "Shopping", desc: "x market" },
    { name: "Cafe H", type: "Food", desc: "x food" },
  ],
});

describe("buildItinerary", () => {
  it("one entry per day with arrival / explore / departure titles", () => {
    const plan = buildItinerary(d, res(travel(), 4), 4);
    expect(plan.map((p) => p.day)).toEqual([1, 2, 3, 4]);
    expect(plan.map((p) => p.title.code)).toEqual(["itin.title.arrival", "itin.title.explore", "itin.title.explore", "itin.title.departure"]);
    expect(plan[1]!.title.params).toEqual({ n: 2 });
  });

  it("arrival is light: 1 place when dayCost ≥ 0.5, 2 when less", () => {
    expect(places(buildItinerary(d, res(travel({ dayCost: 0.5 }), 3), 3)[0]!.items)).toHaveLength(1);
    expect(places(buildItinerary(d, res(travel({ dayCost: 0.25, hours: 2.5 }), 3), 3)[0]!.items)).toHaveLength(2);
    const full = buildItinerary(d, res(travel({ dayCost: 1, hours: 10 }), 3), 3)[0]!;
    expect(places(full.items)).toHaveLength(0);
    expect(full.items.map((i) => i.text)).toContain("itin.leisure.evening");
  });

  it("full days have 3 places relaxed, 4 packed", () => {
    expect(places(buildItinerary(d, res(travel(), 3), 3, "relaxed")[1]!.items)).toHaveLength(3);
    expect(places(buildItinerary(d, res(travel(), 3), 3, "packed")[1]!.items)).toHaveLength(4);
  });

  it("follows curated order with type variety and never repeats a place", () => {
    const plan = buildItinerary(d, res(travel({ dayCost: 0.25, hours: 2 }), 4), 4);
    // arrival takes Falls A, then skips the second waterfall for variety
    expect(places(plan[0]!.items)).toEqual(["Falls A", "View C"]);
    const all = plan.flatMap((p) => places(p.items));
    expect(new Set(all).size).toBe(all.length);
    for (const day of plan) {
      const types = day.items.filter((i) => i.kind === "place").map((i) => i.placeType);
      expect(new Set(types).size).toBe(types.length);
    }
  });

  it("fills with leisure when places run out", () => {
    const plan = buildItinerary(d, res(travel(), 8), 8);
    const last = plan.at(-2)!;
    expect(last.title.code).toBe("itin.title.leisure");
    expect(last.items.every((i) => i.kind === "leisure")).toBe(true);
    expect(last.items.length).toBeGreaterThanOrEqual(2);
    expect(new Set(last.items.map((i) => i.text)).size).toBe(last.items.length);
  });

  it("starts and ends with travel items for the chosen mode", () => {
    const plan = buildItinerary(d, res(travel({ mode: "train", dayCost: 0.75, hours: 9 }), 3), 3);
    expect(plan[0]!.items[0]).toEqual({ kind: "travel", text: "itin.travel.there.train" });
    expect(plan.at(-1)!.items.at(-1)).toEqual({ kind: "travel", text: "itin.travel.back.train" });
  });

  it("overnight legs: arrive in the morning, leave in the evening", () => {
    const plan = buildItinerary(d, res(travel({ overnight: true, dayCost: 0.25, hours: 9 }), 3), 3);
    expect(plan[0]!.items[0]!.text).toBe("itin.travel.arriveOvernight.road");
    expect(places(plan[0]!.items)).toHaveLength(2);
    expect(plan.at(-1)!.items.at(-1)!.text).toBe("itin.travel.leaveOvernight.road");
  });

  it("long journeys add pure travel days each way", () => {
    const plan = buildItinerary(d, res(travel({ mode: "train", dayCost: 1.5, hours: 26 }), 6), 6);
    expect(plan).toHaveLength(6);
    expect(plan[0]!.title.code).toBe("itin.title.transit");
    expect(plan[1]!.title.code).toBe("itin.title.arrival");
    expect(places(plan[1]!.items)).toHaveLength(1);
    expect(plan.at(-1)!.title.code).toBe("itin.title.transit");
  });

  it("a 1-day trip is a day trip", () => {
    const plan = buildItinerary(d, res(travel({ dayCost: 0.25, hours: 2 }), 1), 1);
    expect(plan).toHaveLength(1);
    expect(plan[0]!.title.code).toBe("itin.title.dayTrip");
    expect(places(plan[0]!.items)).toHaveLength(2);
  });

  it("transit days are capped so the trip still has arrival and departure", () => {
    const plan = buildItinerary(d, res(travel({ dayCost: 2.5, hours: 30 }), 3), 3);
    expect(plan).toHaveLength(3);
    expect(plan.map((p) => p.title.code)).toContain("itin.title.arrival");
    expect(plan.map((p) => p.title.code)).toContain("itin.title.departure");
  });
});
