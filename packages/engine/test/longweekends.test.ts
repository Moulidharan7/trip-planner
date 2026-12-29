import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DataBundle, Holiday, LongWeekend } from "@kc/schema";
import { findLongWeekends } from "../src/index.ts";
import { fromDayNum, holidayApplies, isWeeklyOff, toDayNum } from "../src/longweekends.ts";

// Real 2027 holiday data (run `pnpm data` first – CI does).
const bundle = JSON.parse(
  readFileSync(new URL("../../../data/generated/bundle.json", import.meta.url), "utf8"),
) as DataBundle;
const holidays = bundle.holidays.filter((h) => h.date.startsWith("2027"));

const find = (start: string, list: LongWeekend[]) => list.find((w) => w.start === start);
const span = (w: LongWeekend | undefined) => w && `${w.start}..${w.end}`;

describe("date helpers", () => {
  it("round-trips day numbers", () => {
    expect(fromDayNum(toDayNum("2027-01-26"))).toBe("2027-01-26");
    expect(toDayNum("2027-03-01") - toDayNum("2027-02-28")).toBe(1);
  });
  it("knows weekly offs", () => {
    const sat = toDayNum("2027-01-02"); // 1st Saturday
    const sat2 = toDayNum("2027-01-09"); // 2nd Saturday
    const sat4 = toDayNum("2027-01-23"); // 4th Saturday
    const sat5 = toDayNum("2027-01-30"); // 5th Saturday
    const sun = toDayNum("2027-01-03");
    const mon = toDayNum("2027-01-04");
    expect(isWeeklyOff(sat, "sat-sun")).toBe(true);
    expect(isWeeklyOff(sat, "sun")).toBe(false);
    expect(isWeeklyOff(sun, "sun")).toBe(true);
    expect(isWeeklyOff(mon, "sat-sun")).toBe(false);
    expect([sat, sat2, sat4, sat5, sun].map((d) => isWeeklyOff(d, "2nd-4th-sat"))).toEqual([false, true, true, false, true]);
  });
  it("applies holidays by kind and state", () => {
    const g: Holiday = { date: "2027-01-26", name: "Republic Day", kind: "gazetted", scope: "IN" };
    const r: Holiday = { date: "2027-01-14", name: "Makar Sankranti", kind: "restricted", scope: "IN" };
    const s: Holiday = { date: "2027-01-16", name: "Thiruvalluvar Day", kind: "state", scope: "TN" };
    expect(holidayApplies(g, {})).toBe(true);
    expect(holidayApplies(r, {})).toBe(false);
    expect(holidayApplies(r, { includeRestricted: true })).toBe(true);
    expect(holidayApplies(s, {})).toBe(false);
    expect(holidayApplies(s, { state: "KA" })).toBe(false);
    expect(holidayApplies(s, { state: "TN" })).toBe(true);
  });
});

describe("findLongWeekends – 2027 central holidays, Sat+Sun off", () => {
  const natural = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0 });
  const upTo1 = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 1 });
  const upTo3 = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 3 });

  it("natural long weekends need no leave", () => {
    expect(natural.every((w) => w.leavesNeeded === 0 && w.leaveDates.length === 0)).toBe(true);
    expect(natural.map(span)).toEqual([
      "2027-03-26..2027-03-28", // Good Friday
      "2027-04-17..2027-04-19", // Mahavir Jayanti (Mon)
      "2027-05-15..2027-05-17", // Bakrid (Mon)
      "2027-10-29..2027-10-31", // Diwali (Fri)
    ]);
  });

  it("Good Friday Fri 26 Mar → Fri 26–Sun 28", () => {
    const w = find("2027-03-26", natural)!;
    expect(w).toMatchObject({ end: "2027-03-28", days: 3, leavesNeeded: 0 });
    expect(w.holidays).toEqual([{ date: "2027-03-26", name: "Good Friday" }]);
  });

  it("Diwali Fri 29 Oct → 3 days with no leave", () => {
    expect(find("2027-10-29", natural)).toMatchObject({ end: "2027-10-31", days: 3, leavesNeeded: 0 });
  });

  it("Republic Day Tue 26 Jan → 1 leave (Mon 25) → Sat 23–Tue 26", () => {
    expect(find("2027-01-23", natural)).toBeUndefined();
    expect(find("2027-01-23", upTo1)).toEqual({
      start: "2027-01-23",
      end: "2027-01-26",
      days: 4,
      leavesNeeded: 1,
      leaveDates: ["2027-01-25"],
      holidays: [{ date: "2027-01-26", name: "Republic Day" }],
    });
  });

  it("Holi Tue 23 + Good Friday Fri 26 → 3 leaves → Sat 20–Sun 28 (9 days)", () => {
    const w = upTo3.find((x) => x.start === "2027-03-20" && x.days === 9)!;
    expect(w).toBeDefined();
    expect(w.end).toBe("2027-03-28");
    expect(w.leavesNeeded).toBe(3);
    expect(w.leaveDates).toEqual(["2027-03-22", "2027-03-24", "2027-03-25"]);
    expect(w.holidays.map((h) => h.name)).toEqual(["Holi", "Good Friday"]);
    // the natural Good Friday weekend is still offered alongside the big bridge
    expect(find("2027-03-26", upTo3)).toMatchObject({ days: 3, leavesNeeded: 0 });
    // …but not with only 2 leaves allowed
    const upTo2 = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 2 });
    expect(upTo2.some((x) => x.days === 9)).toBe(false);
  });

  it("never exceeds maxLeaves; bridges are ≥4 days; leave dates are working weekdays inside the window", () => {
    for (const w of upTo3) {
      expect(w.leavesNeeded).toBeLessThanOrEqual(3);
      expect(w.leaveDates).toHaveLength(w.leavesNeeded);
      if (w.leavesNeeded > 0) expect(w.days).toBeGreaterThanOrEqual(Math.max(4, 2 * w.leavesNeeded));
      else expect(w.days).toBeGreaterThanOrEqual(3);
      for (const d of w.leaveDates) {
        expect(d >= w.start && d <= w.end).toBe(true);
        const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
        expect(wd).not.toBe(0);
        expect(wd).not.toBe(6);
        expect(holidays.some((h) => h.date === d && h.kind === "gazetted")).toBe(false);
      }
      expect(toDayNum(w.end) - toDayNum(w.start) + 1).toBe(w.days);
    }
  });

  it("is sorted by start date with no duplicates", () => {
    const keys = upTo3.map(span);
    expect(new Set(keys).size).toBe(keys.length);
    const starts = upTo3.map((w) => w.start);
    expect([...starts].sort()).toEqual(starts);
  });

  it("drops heavily overlapping, worse windows", () => {
    // Tue 23–Sun 28 (2 leaves, 6 days) overlaps the 9-day Holi bridge heavily and is no better → dropped
    expect(upTo3.some((w) => w.start === "2027-03-23" && w.end === "2027-03-28")).toBe(false);
    for (let i = 0; i < upTo3.length; i++)
      for (let j = i + 1; j < upTo3.length; j++) {
        const a = upTo3[i]!;
        const b = upTo3[j]!;
        const shared = Math.min(toDayNum(a.end), toDayNum(b.end)) - Math.max(toDayNum(a.start), toDayNum(b.start)) + 1;
        const union = Math.max(toDayNum(a.end), toDayNum(b.end)) - Math.min(toDayNum(a.start), toDayNum(b.start)) + 1;
        expect(shared / union).toBeLessThanOrEqual(0.5);
      }
  });

  it("respects from/to (windows starting inside the range)", () => {
    const h2 = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 1, from: "2027-04-01", to: "2027-09-30" });
    expect(h2.length).toBeGreaterThan(0);
    expect(h2.every((w) => w.start >= "2027-04-01" && w.start <= "2027-09-30")).toBe(true);
    expect(find("2027-01-23", h2)).toBeUndefined();
  });

  it("minDays can ask for longer windows only", () => {
    const long = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 3, minDays: 6 });
    expect(long.length).toBeGreaterThan(0);
    expect(long.every((w) => w.days >= 6)).toBe(true);
  });
});

describe("findLongWeekends – weekly-off patterns", () => {
  it("Sunday-only: Good Friday alone is not a long weekend (Saturday is working)", () => {
    const sun = findLongWeekends(holidays, { weeklyOff: "sun", maxLeaves: 0 });
    expect(find("2027-03-26", sun)).toBeUndefined();
    // Sunday-only bridges count Saturday as a leave day
    const sun2 = findLongWeekends(holidays, { weeklyOff: "sun", maxLeaves: 2 });
    const bp = find("2027-05-20", sun2)!; // Buddha Purnima Thu → Fri + Sat leave → Sun
    expect(bp).toMatchObject({ end: "2027-05-23", days: 4, leavesNeeded: 2, leaveDates: ["2027-05-21", "2027-05-22"] });
  });

  it("bridges must be worth it: at least 2 days off per leave", () => {
    // 2nd-4th-sat: Muharram Wed 16 Jun → Thu, Fri + 3rd Saturday as leave → Sun 20 = 3 leaves for 5 days → dropped
    const alt = findLongWeekends(holidays, { weeklyOff: "2nd-4th-sat", maxLeaves: 3 });
    expect(alt.some((w) => w.start === "2027-06-16" && w.end === "2027-06-20")).toBe(false);
    expect(alt.every((w) => w.days >= 2 * w.leavesNeeded)).toBe(true);
  });

  it("2nd & 4th Saturday: Good Friday weekend works (27 Mar is the 4th Saturday)", () => {
    const alt = findLongWeekends(holidays, { weeklyOff: "2nd-4th-sat", maxLeaves: 0 });
    expect(find("2027-03-26", alt)).toMatchObject({ end: "2027-03-28", days: 3, leavesNeeded: 0 });
  });

  it("2nd & 4th Saturday: Diwali weekend needs a leave (30 Oct is the 5th Saturday)", () => {
    const alt0 = findLongWeekends(holidays, { weeklyOff: "2nd-4th-sat", maxLeaves: 0 });
    expect(find("2027-10-29", alt0)).toBeUndefined();
  });

  it("2nd & 4th Saturday: Mahavir Jayanti Mon 19 Apr – 17 Apr is the 3rd Saturday, so no natural window", () => {
    const sat = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0 });
    const alt = findLongWeekends(holidays, { weeklyOff: "2nd-4th-sat", maxLeaves: 0 });
    expect(find("2027-04-17", sat)).toBeDefined();
    expect(alt.some((w) => w.holidays.some((h) => h.name === "Mahavir Jayanti"))).toBe(false);
  });
});

describe("findLongWeekends – state and optional holidays", () => {
  it("Tamil Nadu: Pongal week becomes a 4-day weekend without leave", () => {
    const central = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0 });
    const tn = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0, state: "TN" });
    expect(central.some((w) => w.start.startsWith("2027-01-1"))).toBe(false);
    const pongal = find("2027-01-15", tn)!;
    expect(pongal).toMatchObject({ end: "2027-01-17", days: 3, leavesNeeded: 0 });
    // Deepavali Thu 28 Oct (TN) + Diwali Fri 29 (central) → Thu–Sun
    expect(find("2027-10-28", tn)).toMatchObject({ end: "2027-10-31", days: 4, leavesNeeded: 0 });
  });

  it("other states' holidays are ignored", () => {
    const ka = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0, state: "KA" });
    expect(ka.some((w) => w.holidays.some((h) => h.name === "Thiruvalluvar Day"))).toBe(false);
  });

  it("optional (restricted) holidays only count when asked, and duplicate names merge", () => {
    const base = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0 });
    const opt = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 0, includeRestricted: true, state: "TN" });
    expect(find("2027-01-01", base)).toBeUndefined();
    expect(find("2027-01-01", opt)).toMatchObject({ end: "2027-01-03", days: 3 });
    const pongal = find("2027-01-14", opt)!;
    expect(pongal.days).toBe(4);
    expect(pongal.holidays.find((h) => h.date === "2027-01-15")?.name).toBe("Pongal");
    const opt2 = findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 2, includeRestricted: true, state: "TN" });
    const tny = opt2.flatMap((w) => w.holidays).find((h) => h.date === "2027-04-14")!;
    expect(tny.name).toBe("Vaisakhi / Vishu / Tamil New Year");
  });
});

describe("findLongWeekends – edge cases", () => {
  it("handles empty input and bad ranges", () => {
    expect(findLongWeekends([], { weeklyOff: "sat-sun", maxLeaves: 2 })).toEqual([]);
    expect(findLongWeekends(holidays, { weeklyOff: "sat-sun", maxLeaves: 2, from: "2027-12-31", to: "2027-01-01" })).toEqual([]);
  });

  it("completes windows that run past the end of the range", () => {
    const h: Holiday[] = [{ date: "2027-12-31", name: "Test Fri", kind: "gazetted", scope: "IN" }];
    const w = findLongWeekends(h, { weeklyOff: "sat-sun", maxLeaves: 0 });
    expect(w.map(span)).toEqual(["2027-12-31..2028-01-02"]);
  });
});
