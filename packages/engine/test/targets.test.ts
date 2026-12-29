/**
 * Product-owner target behaviour (Dec 2026) on the real curated bundle – run `pnpm data` first.
 * These encode how a real Indian traveller expects the lists to feel: weekend trips stay close, 3-day trips
 * stay within a day's drive or one night on a train, flights only lead when the trip is long enough,
 * and each metro's classic getaways show up. Use robust "≥ N of {set}" checks: destinations keep being added.
 */
import { describe, expect, it } from "vitest";
import type { Query, Result } from "@kc/schema";
import { rank } from "../src/index.ts";
import { loadBundle, q } from "./helpers.ts";

const data = loadBundle();
const METROS = ["bengaluru", "chennai", "hyderabad", "mumbai", "pune", "delhi", "kolkata", "ahmedabad"];
const MONTHS = [1, 4, 7, 10] as const;
const GROUPS = ["family", "friends", "couple"] as const;
const label = (r: Result) => `${r.id} (${r.travel.mode}${r.travel.overnight ? " overnight" : ""} ${r.travel.hours} h)`;
const top = (query: Query, n = 8) => rank(query, data).slice(0, n);
const ids = (query: Query, n = 8) => top(query, n).map((r) => r.id);
const countIn = (list: string[], set: string[]) => list.filter((id) => set.includes(id)).length;
const nightTrain = (r: Result) => r.travel.mode === "train" && r.travel.overnight;

/** Every metro × month × group combination for a trip length. */
function* grid(days: number) {
  for (const c of METROS) for (const month of MONTHS) for (const group of GROUPS) yield { c, month, group, query: q(c, { days, month, group }) };
}

describe("trip length shapes the list", () => {
  it("weekend (2 days): top 5 ≤ 6 h or one night train ≤ 10 h; no road > 8 h in top 8; no flight in top 10", () => {
    const bad: string[] = [];
    for (const { c, month, group, query } of grid(2)) {
      const all = rank(query, data);
      const res = all.slice(0, 10);
      const top5 = res.slice(0, 5);
      // flights only fill the top 10 once every road/train option within 10 h is listed (Kolkata has only ~8)
      const lastNear = Math.max(...all.map((r, i) => (r.travel.mode !== "flight" && r.travel.hours <= 10 ? i : -1)));
      // Kolkata has only 3 road/train options within 6 h (data gap: Mandarmani, Bishnupur, Purulia… are missing):
      // there, longer trips may fill the top 5 / top 8 once the close ones are used up
      const within6 = all.filter((r) => r.travel.mode !== "flight" && r.travel.hours <= 6).length;
      const sparse = within6 < 5;
      const ok =
        top5.every((r) => r.travel.hours <= 6 || (nightTrain(r) && r.travel.hours <= 10)) &&
        top5.filter((r) => r.travel.hours > 6).length <= Math.max(1, 5 - within6) &&
        (sparse || !res.slice(0, 8).some((r) => r.travel.mode === "road" && r.travel.hours > 8)) &&
        res.every((r, i) => r.travel.mode !== "flight" || i > lastNear);
      if (!ok) bad.push(`${c} · ${group} · month ${month}: ${res.map(label).join(", ")}`);
    }
    expect(bad).toEqual([]);
  });

  it("3 days: top 5 ≤ 8 h by road or one night train; no road > 9 h in top 8; flights only after closer options", () => {
    const bad: string[] = [];
    for (const { c, month, group, query } of grid(3)) {
      const all = rank(query, data);
      const res = all.slice(0, 8);
      // "flights only if nothing reasonable exists": below every road/train option within 10 h
      const lastNear = Math.max(...all.map((r, i) => (r.travel.mode !== "flight" && r.travel.hours <= 10 ? i : -1)));
      const ok =
        res.slice(0, 5).every((r) => r.travel.hours <= 8 || (nightTrain(r) && r.travel.hours <= 13)) &&
        !res.some((r) => r.travel.mode === "road" && r.travel.hours > 9) &&
        res.every((r, i) => r.travel.mode !== "flight" || i > lastNear);
      if (!ok) bad.push(`${c} · ${group} · month ${month}: ${res.map(label).join(", ")}`);
    }
    expect(bad).toEqual([]);
  });

  it("4 days · Kolkata · family · Oct: regional classics lead, no flight in the top 3", () => {
    const res = top(q("kolkata", { days: 4, group: "family", month: 10 }), 5);
    const where = res.map(label).join(", ");
    expect(countIn(res.map((r) => r.id), ["darjeeling", "puri", "digha", "sundarbans", "gangtok", "bhubaneswar"]), where).toBeGreaterThanOrEqual(2);
    for (const r of res.slice(0, 3)) expect(r.travel.mode, where).not.toBe("flight");
  });

  it("10 days · Delhi · friends · Jul: a long-haul Himalayan trip makes the top 10", () => {
    expect(countIn(ids(q("delhi", { days: 10, group: "friends", month: 7 }), 10), ["ladakh", "spiti", "zanskar"])).toBeGreaterThanOrEqual(1);
  });

  it("7 days: one-day stops near home do not lead a week-long trip", () => {
    const bad: string[] = [];
    for (const c of METROS) {
      const res = top(q(c, { days: 7, group: "couple", month: 11 }), 5);
      for (const r of res) if (data.destinations.find((d) => d.id === r.id)!.days[1] <= 1) bad.push(`${c}: ${label(r)}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("metro classics", () => {
  it("Bengaluru · 3 days · family · Jan → southern hills and Mysuru; Coorg in the top 10", () => {
    const query = q("bengaluru", { days: 3, group: "family", month: 1 });
    const set = ["coorg", "chikmagalur", "ooty", "wayanad", "yercaud", "kodaikanal", "sakleshpur", "mysuru", "kabini", "bandipur"];
    expect(countIn(ids(query), set)).toBeGreaterThanOrEqual(3);
    expect(ids(query, 10)).toContain("coorg");
  });

  it("Bengaluru · 2 days · family → short drives dominate", () => {
    const set = ["nandi-hills", "mysuru", "lepakshi", "yelagiri", "horsley-hills", "hogenakkal", "bandipur", "yercaud", "sakleshpur", "kabini"];
    for (const month of [1, 4, 10]) expect(countIn(ids(q("bengaluru", { days: 2, group: "family", month }), 5), set), `month ${month}`).toBeGreaterThanOrEqual(4);
  });

  it("Chennai · 2 days · family · Jan → Mahabalipuram, Pondicherry, Yelagiri, Tirupati-type ≤ 6 h", () => {
    const res = top(q("chennai", { days: 2, group: "family", month: 1 }), 5);
    expect(countIn(res.map((r) => r.id), ["mahabalipuram", "pondicherry", "yelagiri", "tirupati", "horsley-hills"])).toBeGreaterThanOrEqual(3);
  });

  it("Mumbai · 2 days · friends · Jul → monsoon ghats", () => {
    // malshej and bhandardara are not in the data yet
    const set = ["lonavala", "matheran", "igatpuri", "kolad", "malshej", "bhandardara"];
    expect(countIn(ids(q("mumbai", { days: 2, group: "friends", month: 7 }), 5), set)).toBeGreaterThanOrEqual(3);
  });

  it("Pune · 2 days · friends · Aug → Sahyadri getaways ≤ 4 h", () => {
    const res = top(q("pune", { days: 2, group: "friends", month: 8 }), 5);
    const set = ["lonavala", "mahabaleshwar", "bhandardara", "malshej", "kolad", "matheran", "igatpuri", "alibaug"];
    expect(countIn(res.map((r) => r.id), set), res.map(label).join(", ")).toBeGreaterThanOrEqual(3);
    for (const r of res.slice(0, 3)) expect(r.travel.hours, label(r)).toBeLessThanOrEqual(4);
  });

  it("Hyderabad · 3 days · family · Jan → Telangana/Andhra/Karnataka classics", () => {
    const set = ["ananthagiri-hills", "srisailam", "bidar", "warangal", "nagarjuna-sagar", "hampi"];
    expect(countIn(ids(q("hyderabad", { days: 3, group: "family", month: 1 }), 5), set)).toBeGreaterThanOrEqual(2);
  });

  it("Delhi · 3 days · couple · Feb → Golden-triangle and Himalayan-foothill classics", () => {
    // neemrana is not in the data yet
    const set = ["agra", "jaipur", "rishikesh", "mussoorie", "shimla", "kasauli", "lansdowne", "neemrana"];
    expect(countIn(ids(q("delhi", { days: 3, group: "couple", month: 2 })), set)).toBeGreaterThanOrEqual(3);
  });

  it("Kolkata · 2 days · family · Dec → Digha, Shantiniketan, Sundarbans-type", () => {
    // mandarmani is not in the data yet
    const set = ["digha", "mandarmani", "shantiniketan", "sundarbans"];
    expect(countIn(ids(q("kolkata", { days: 2, group: "family", month: 12 }), 5), set)).toBeGreaterThanOrEqual(2);
  });

  it("Ahmedabad · 3 days · family · Dec → Udaipur, Kutch, Saputara, Mount Abu-type", () => {
    const set = ["udaipur", "rann-of-kutch", "saputara", "mountabu", "polo-forest", "statue-of-unity"];
    expect(countIn(ids(q("ahmedabad", { days: 3, group: "family", month: 12 }), 5), set)).toBeGreaterThanOrEqual(2);
  });
});
