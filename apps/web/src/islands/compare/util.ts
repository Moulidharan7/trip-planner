/**
 * Pure helpers for the compare table (no DOM) – unit-tested in test/compare.test.ts.
 */
import type { Destination, Festival, Query } from "@kc/schema";

/** Months (1–12) a festival touches, wrapping over the new year (e.g. 30 Dec – 2 Jan → [12, 1]). */
export function festivalMonths(f: Pick<Festival, "start" | "end">): number[] {
  const out: number[] = [];
  let y = Number(f.start.slice(0, 4));
  let m = Number(f.start.slice(5, 7));
  const endY = Number(f.end.slice(0, 4));
  const endM = Number(f.end.slice(5, 7));
  for (let guard = 0; guard < 13 && (y < endY || (y === endY && m <= endM)); guard++) {
    if (!out.includes(m)) out.push(m);
    m = m === 12 ? 1 : m + 1;
    if (m === 1) y++;
  }
  return out;
}

/** Festivals best experienced at `destId` that fall in `month`, earliest first. */
export function festivalsIn(festivals: Festival[] | undefined, destId: string, month: number): Festival[] {
  return (festivals ?? [])
    .filter((f) => f.destinations.includes(destId) && festivalMonths(f).includes(month))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** "14 Jan", "21–25 Jan", "30 Sep – 2 Oct" with the given month names. */
export function fmtFestRange(f: Pick<Festival, "start" | "end">, months: string[]): string {
  const day = (s: string) => Number(s.slice(8, 10));
  const mon = (s: string) => months[Number(s.slice(5, 7)) - 1] ?? "";
  if (f.start === f.end) return `${day(f.start)} ${mon(f.start)}`;
  if (f.start.slice(0, 7) === f.end.slice(0, 7)) return `${day(f.start)}–${day(f.end)} ${mon(f.end)}`;
  return `${day(f.start)} ${mon(f.start)} – ${day(f.end)} ${mon(f.end)}`;
}

export type Season = "good" | "off" | "closed";
export type Crowd = "peak" | "peakLw" | "calm";

/** Season in the query month: hard closure → closed, curated best month → good, else off. */
export function seasonIn(d: Pick<Destination, "best" | "closures">, month: number): Season {
  if (d.closures.some((c) => c.hard && c.months.includes(month))) return "closed";
  return d.best.includes(month) ? "good" : "off";
}

/** Crowd level in the query month (curated peak months; a long weekend makes peak worse). */
export function crowdIn(d: Pick<Destination, "peak">, q: Pick<Query, "month" | "longWeekend">): Crowd {
  if (!d.peak.includes(q.month)) return "calm";
  return q.longWeekend ? "peakLw" : "peak";
}

/** Group fit 0–5 for the query: the group score, lowered by kids/seniors fit when they come. */
export function groupFit(d: Pick<Destination, "fit">, q: Pick<Query, "group" | "kids" | "seniors">): number {
  let n = d.fit[q.group];
  if (q.kids) n = Math.min(n, d.fit.kids);
  if (q.seniors) n = Math.min(n, d.fit.seniors);
  return n;
}

/** Indexes of the best value in a row (ties all win); empty when every value is equal or there is one column. */
export function bestIndexes(values: (number | undefined)[], higherIsBetter: boolean): number[] {
  const nums = values.filter((v): v is number => v !== undefined);
  if (nums.length < 2 || nums.every((v) => v === nums[0])) return [];
  const best = higherIsBetter ? Math.max(...nums) : Math.min(...nums);
  return values.flatMap((v, i) => (v === best ? [i] : []));
}
