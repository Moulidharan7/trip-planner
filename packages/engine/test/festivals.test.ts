import { describe, expect, it } from "vitest";
import type { DataBundle, Destination, Festival } from "@kc/schema";
import { explain, formatMsg, rank } from "../src/index.ts";
import { FESTIVAL_BONUS, festivalMonths, WEIGHTS } from "../src/rank.ts";
import { dest, loadBundle, q } from "./helpers.ts";

const real = loadBundle();
const fest = (over: Partial<Festival> = {}): Festival => ({
  id: "test-fest",
  name: "Test Utsav",
  start: "2027-03-10",
  end: "2027-03-12",
  destinations: ["near"],
  desc: "A test festival.",
  confirmed: false,
  source: "https://en.wikipedia.org/wiki/Test",
  ...over,
});
const bundle = (destinations: Destination[], festivals?: Festival[]): DataBundle => ({
  version: "test",
  destinations,
  cities: real.cities,
  holidays: [],
  ...(festivals ? { festivals } : {}),
});
const near = dest({ id: "near", lat: 13.32, lng: 75.77, best: [10, 11, 12, 1, 2] });

describe("festivalMonths", () => {
  it("single month, multi-month and year-wrapping ranges", () => {
    expect(festivalMonths({ start: "2027-03-10", end: "2027-03-12" })).toEqual([3]);
    expect(festivalMonths({ start: "2027-09-30", end: "2027-10-09" })).toEqual([9, 10]);
    expect(festivalMonths({ start: "2027-11-01", end: "2028-02-28" })).toEqual([11, 12, 1, 2]);
    expect(festivalMonths({ start: "2027-01-01", end: "2029-01-01" })).toHaveLength(12);
  });
});

describe("festival reason and bonus", () => {
  it("adds reason.festival when a festival overlaps the travel month", () => {
    const b = bundle([near], [fest()]);
    const r = explain(q("bengaluru", { month: 3 }), b, "near")!;
    expect(r.reasons).toContainEqual({ code: "reason.festival", params: { name: "Test Utsav", month: "Mar", monthNum: 3 } });
    expect(formatMsg(r.reasons.find((m) => m.code === "reason.festival")!)).toBe("Test Utsav happens in Mar");
    const other = explain(q("bengaluru", { month: 4 }), b, "near")!;
    expect(other.reasons.map((m) => m.code)).not.toContain("reason.festival");
  });

  it("bumps the score a little (no more than the highlight bonus)", () => {
    const query = q("bengaluru", { month: 3 });
    const without = explain(query, bundle([near]), "near")!.score;
    const withF = explain(query, bundle([near], [fest()]), "near")!.score;
    expect(withF).toBeGreaterThan(without);
    // season weight × bonus, as a share of all weights (percent) – plus 1 point of rounding slack
    const wsum = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
    expect(withF - without).toBeLessThanOrEqual(Math.ceil((100 * WEIGHTS.season * FESTIVAL_BONUS) / wsum) + 1);
    expect(FESTIVAL_BONUS).toBeLessThanOrEqual(0.1); // smallest highlight bonus (in-season highlight)
  });

  it("does not double-count a festival highlight and replaces its generic reason", () => {
    const hl = dest({ ...near, highlights: [{ months: [3], tag: "festival", text: "Big temple festival" }] });
    const query = q("bengaluru", { month: 3 });
    const a = explain(query, bundle([hl]), "near")!;
    const b = explain(query, bundle([hl], [fest()]), "near")!;
    expect(b.score).toBe(a.score);
    expect(b.reasons.map((m) => m.code)).toContain("reason.festival");
    expect(b.reasons.map((m) => m.code)).not.toContain("reason.highlight");
  });

  it("ignores festivals at other destinations and bundles without festivals", () => {
    const query = q("bengaluru", { month: 3 });
    const r = explain(query, bundle([near], [fest({ destinations: ["elsewhere"] })]), "near")!;
    expect(r.reasons.map((m) => m.code)).not.toContain("reason.festival");
    expect(rank(query, bundle([near])).length).toBe(1);
  });

  it("real data: Mysuru in Oct mentions Dasara", () => {
    const r = explain(q("bengaluru", { month: 10, days: 3 }), real, "mysuru")!;
    expect(r.reasons).toContainEqual(expect.objectContaining({ code: "reason.festival", params: expect.objectContaining({ name: "Mysuru Dasara" }) }));
  });
});
