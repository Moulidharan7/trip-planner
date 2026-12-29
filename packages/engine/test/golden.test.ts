/**
 * Golden queries on the real curated bundle (run `pnpm data` first).
 * Robust expectations only ("top 8 contains ≥ N of {set}") – more destinations are being added.
 */
import { describe, expect, it } from "vitest";
import type { Query } from "@kc/schema";
import { buildItinerary, rank } from "../src/index.ts";
import { loadBundle, q } from "./helpers.ts";

const data = loadBundle();
const top = (query: Query, n = 8) => rank(query, data).slice(0, n).map((r) => r.id);
const countIn = (ids: string[], set: string[]) => ids.filter((id) => set.includes(id)).length;

describe("golden queries", () => {
  it("Bengaluru · 3 days · family · Jan → southern hills", () => {
    const ids = top(q("bengaluru", { days: 3, group: "family", month: 1 }));
    expect(countIn(ids, ["coorg", "chikmagalur", "ooty", "wayanad", "yercaud", "kodaikanal", "munnar"])).toBeGreaterThanOrEqual(2);
  });

  it("Delhi · 4 days · friends · Dec · snow → Himalayan snow towns", () => {
    const ids = top(q("delhi", { days: 4, group: "friends", month: 12, interests: ["snow"] }));
    expect(countIn(ids, ["manali", "shimla", "auli", "kashmir", "dalhousie"])).toBeGreaterThanOrEqual(2);
  });

  it("Delhi · 3 days · family + seniors · Jul → no Ladakh / Spiti", () => {
    const ids = rank(q("delhi", { days: 3, group: "family", seniors: true, month: 7 }), data).map((r) => r.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain("ladakh");
    expect(ids).not.toContain("spiti");
  });

  it("Mumbai · 2 days · Jul → Lonavala in top 3", () => {
    expect(top(q("mumbai", { days: 2, month: 7 }), 3)).toContain("lonavala");
  });

  it("Kolkata · 5 days · Oct → Darjeeling or Gangtok", () => {
    const ids = top(q("kolkata", { days: 5, month: 10 }));
    expect(countIn(ids, ["darjeeling", "gangtok"])).toBeGreaterThanOrEqual(1);
  });

  it("Chennai · 2 days · family · Jan → a nearby hill, not the Himalaya", () => {
    // Yelagiri (≈5 h), not Yercaud (≈7 h overnight): weekend top 5 must be ≤ 6 h away (product target, Dec 2026)
    const ids = top(q("chennai", { days: 2, group: "family", month: 1 }), 5);
    expect(countIn(ids, ["yelagiri", "horsley-hills", "yercaud"])).toBeGreaterThanOrEqual(1);
    expect(countIn(ids, ["manali", "ladakh", "spiti", "tawang", "kashmir"])).toBe(0);
  });

  it("Delhi · 10 days · friends · Jul → Ladakh or Spiti open and ranked", () => {
    // Top 15, not 8: with real road data Spiti is a 2-day drive (≈790 km via Manali, ≈18 h) instead of the old
    // straight-line guess of one 12.5 h night, so it no longer outranks the closer Himachal towns.
    const ids = top(q("delhi", { days: 10, group: "friends", month: 7 }), 15);
    expect(countIn(ids, ["ladakh", "spiti"])).toBeGreaterThanOrEqual(1);
    const all = rank(q("delhi", { days: 10, group: "friends", month: 7 }), data).map((r) => r.id);
    expect(all).toContain("ladakh");
    expect(all).toContain("spiti");
  });

  it("Delhi · Jan → Spiti and Ladakh excluded as closed", () => {
    const all = rank(q("delhi", { days: 10, group: "friends", month: 1 }), data, { includeExcluded: true });
    for (const id of ["spiti", "ladakh"]) expect(all.find((r) => r.id === id)?.excluded?.code).toBe("excl.closed");
  });

  it("every top result yields a full itinerary", () => {
    const query = q("pune", { days: 4, month: 11 });
    for (const r of rank(query, data).slice(0, 5)) {
      const d = data.destinations.find((x) => x.id === r.id)!;
      const plan = buildItinerary(d, r, query.days);
      expect(plan).toHaveLength(4);
      expect(plan.some((day) => day.items.some((i) => i.kind === "place"))).toBe(true);
    }
  });

  it("weekend trips stay close: top 3 for a 2-day trip are ≤ 7 h away or one overnight ≤ 12 h", () => {
    for (const c of ["bengaluru", "chennai", "hyderabad", "mumbai", "pune", "delhi", "kolkata", "ahmedabad"]) {
      const res = rank(q(c, { days: 2, group: "family", month: 2 }), data).slice(0, 3);
      for (const r of res) {
        const ok = r.travel.hours <= 7 || (r.travel.overnight && r.travel.hours <= 12);
        expect(ok, `${c} → ${r.id} (${r.travel.mode} ${r.travel.hours} h)`).toBe(true);
      }
    }
  });

  it("Chennai · 2 days · Mar → Mahabalipuram in top 3", () => {
    expect(top(q("chennai", { days: 2, group: "family", month: 3 }), 3)).toContain("mahabalipuram");
  });

  it("Kolkata · 5 days · Oct → Darjeeling in top 3 (overnight train)", () => {
    expect(top(q("kolkata", { days: 5, group: "family", month: 10 }), 3)).toContain("darjeeling");
  });
});
