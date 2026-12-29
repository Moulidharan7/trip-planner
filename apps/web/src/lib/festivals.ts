/**
 * Build-time helpers for the festival calendar (/festivals) and the "Festivals here" section.
 */
import type { Destination, Festival, StateCode } from "@kc/schema";
import { fmtDate, fmtRangeShort, fmtShort } from "../islands/longweekends/util";
import type { Lang } from "../i18n";

export const REGIONS = ["north", "west", "south", "east", "northeast", "central"] as const;
export type Region = (typeof REGIONS)[number];

/** Broad region of each state / UT (used by the region filter). */
export const REGION_OF_STATE: Record<StateCode, Region> = {
  JK: "north", LA: "north", HP: "north", PB: "north", HR: "north", CH: "north", DL: "north", UK: "north", UP: "north",
  RJ: "west", GJ: "west", MH: "west", GA: "west", DD: "west",
  KA: "south", KL: "south", TN: "south", AP: "south", TG: "south", PY: "south", LD: "south", AN: "south",
  WB: "east", OR: "east", BR: "east", JH: "east",
  AS: "northeast", AR: "northeast", ML: "northeast", SK: "northeast", NL: "northeast", MN: "northeast", MZ: "northeast", TR: "northeast",
  MP: "central", CG: "central",
};

/** Regions a festival belongs to (from its destinations' states, falling back to its own state). */
export function festivalRegions(f: Festival, destById: Map<string, Destination>): Region[] {
  const states = f.destinations.map((id) => destById.get(id)?.state).filter((s): s is StateCode => !!s);
  if (!states.length && f.state) states.push(f.state);
  return [...new Set(states.map((s) => REGION_OF_STATE[s]))];
}

/** Months (1–12) of `year` that the festival overlaps, in order. */
export function monthsInYear(f: Pick<Festival, "start" | "end">, year: number): number[] {
  const from = f.start < `${year}-01-01` ? `${year}-01-01` : f.start;
  const to = f.end > `${year}-12-31` ? `${year}-12-31` : f.end;
  if (from > to) return [];
  const out: number[] = [];
  for (let m = Number(from.slice(5, 7)); m <= Number(to.slice(5, 7)); m++) out.push(m);
  return out;
}

/** "14 Jan", "21–25 Jan", "30 Sept – 9 Oct", or with years when the event spans two years. */
export function fmtFestDates(lang: Lang, f: Pick<Festival, "start" | "end">): string {
  if (f.start === f.end) return fmtShort(lang, f.start);
  if (f.start.slice(0, 4) !== f.end.slice(0, 4)) {
    const o = { day: "numeric", month: "short", year: "numeric" } as const;
    return `${fmtDate(lang, f.start, o)} – ${fmtDate(lang, f.end, o)}`;
  }
  return fmtRangeShort(lang, f.start, f.end);
}

/** Calendar year of the festival list (latest start year). */
export const festivalYear = (festivals: Festival[]) => Math.max(...festivals.map((f) => Number(f.start.slice(0, 4))));
