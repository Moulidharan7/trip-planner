/**
 * Long weekends + leave bridges. Owned by the long-weekends worker.
 * Re-exported from index.ts – keep the signature stable.
 *
 * Model: every calendar day is either "off" (weekly off or a holiday that applies to the user) or a
 * working day. A window is a run of consecutive off days, optionally joined to the next run(s) by taking
 * the working days in between as leave ("bridge"). All date maths is done on UTC day numbers – no time
 * zones, no DOM, no I/O.
 */
import type { Holiday, LongWeekend, StateCode, WeeklyOff } from "@kc/schema";

export interface LongWeekendOptions {
  /** Only windows starting on/after this date (YYYY-MM-DD). */
  from?: string;
  /** Only windows starting on/before this date (YYYY-MM-DD). */
  to?: string;
  state?: StateCode;
  weeklyOff: WeeklyOff;
  /** Max leave days to bridge (0 = only natural long weekends). */
  maxLeaves: number;
  /** Treat central restricted holidays as days off. */
  includeRestricted?: boolean;
  /** Minimum consecutive days off to count as a window (default 3). */
  minDays?: number;
}

const DAY_MS = 86_400_000;
/** Bridged windows (≥1 leave) must give at least this many days in total – and at least 2 days per leave. */
const MIN_BRIDGE_DAYS = 4;
/** Two windows "overlap heavily" when shared days / union days exceed this. */
const HEAVY_OVERLAP = 0.5;
/** Extra days scanned around [from, to] so runs crossing the edges are complete. */
const PAD_DAYS = 14;

/** "2027-01-26" → days since 1970-01-01 (UTC). */
export function toDayNum(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** Days since 1970-01-01 (UTC) → "2027-01-26". */
export function fromDayNum(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** Is this date a weekly off for the given pattern? `2nd-4th-sat` = Sundays + 2nd and 4th Saturdays. */
export function isWeeklyOff(dayNum: number, pattern: WeeklyOff): boolean {
  const d = new Date(dayNum * DAY_MS);
  const wd = d.getUTCDay(); // 0 = Sun … 6 = Sat
  if (wd === 0) return true;
  if (wd !== 6) return false;
  if (pattern === "sat-sun") return true;
  if (pattern === "sun") return false;
  const nth = Math.ceil(d.getUTCDate() / 7); // 1st … 5th Saturday of the month
  return nth === 2 || nth === 4;
}

/** Does this holiday give the user a day off? */
export function holidayApplies(h: Holiday, opts: Pick<LongWeekendOptions, "state" | "includeRestricted">): boolean {
  if (h.kind === "gazetted") return h.scope === "IN";
  if (h.kind === "restricted") return !!opts.includeRestricted && h.scope === "IN";
  return !!opts.state && h.scope === opts.state;
}

interface Run {
  start: number;
  end: number;
}

interface Candidate extends Run {
  days: number;
  leaves: number[];
}

/** Find long weekends and "take N leaves, get M days" bridges. */
export function findLongWeekends(holidays: Holiday[], opts: LongWeekendOptions): LongWeekend[] {
  const minDays = Math.max(1, opts.minDays ?? 3);
  const maxLeaves = Math.max(0, Math.floor(opts.maxLeaves));

  // Holidays that apply, grouped by day (unique names per day, e.g. central + state "Pongal").
  const names = new Map<number, string[]>();
  for (const h of holidays) {
    if (!holidayApplies(h, opts)) continue;
    const n = toDayNum(h.date);
    const list = names.get(n) ?? [];
    const lower = h.name.toLowerCase();
    // Skip duplicates like central "Pongal" + state "Pongal", or "Tamil New Year" inside "Vishu / Tamil New Year".
    if (!list.some((x) => x.toLowerCase().includes(lower))) {
      const idx = list.findIndex((x) => lower.includes(x.toLowerCase()));
      if (idx >= 0) list[idx] = h.name;
      else list.push(h.name);
    }
    names.set(n, list);
  }

  // Scan range: explicit from/to, else the whole calendar year(s) covered by the holiday list.
  const years = holidays.map((h) => Number(h.date.slice(0, 4)));
  if (!opts.from && years.length === 0) return [];
  const from = opts.from ? toDayNum(opts.from) : toDayNum(`${Math.min(...years)}-01-01`);
  const to = opts.to
    ? toDayNum(opts.to)
    : toDayNum(`${years.length ? Math.max(...years) : new Date(from * DAY_MS).getUTCFullYear()}-12-31`);
  if (to < from) return [];

  const isOff = (n: number) => names.has(n) || isWeeklyOff(n, opts.weeklyOff);

  // 1. Maximal runs of off days.
  const runs: Run[] = [];
  for (let n = from - PAD_DAYS; n <= to + PAD_DAYS; n++) {
    if (!isOff(n)) continue;
    const last = runs[runs.length - 1];
    if (last && last.end === n - 1) last.end = n;
    else runs.push({ start: n, end: n });
  }

  // 2. Candidates: natural runs (≥ minDays) and bridges joining runs i..j with ≤ maxLeaves working days.
  const candidates: Candidate[] = [];
  for (let i = 0; i < runs.length; i++) {
    const first = runs[i]!;
    if (first.start < from || first.start > to) continue;
    const leaves: number[] = [];
    for (let j = i; j < runs.length; j++) {
      const run = runs[j]!;
      if (j > i) {
        for (let n = runs[j - 1]!.end + 1; n < run.start; n++) leaves.push(n);
        if (leaves.length > maxLeaves) break;
      }
      const days = run.end - first.start + 1;
      const minTotal = leaves.length === 0 ? minDays : Math.max(MIN_BRIDGE_DAYS, minDays, 2 * leaves.length);
      if (days >= minTotal) candidates.push({ start: first.start, end: run.end, days, leaves: [...leaves] });
    }
  }

  // 3. Best first (fewest leaves per extra day, then longer, then fewer leaves), drop heavy overlaps.
  const cost = (c: Candidate) => c.leaves.length / Math.max(1, c.days - c.leaves.length);
  candidates.sort((a, b) => cost(a) - cost(b) || b.days - a.days || a.leaves.length - b.leaves.length || a.start - b.start);
  const kept: Candidate[] = [];
  for (const c of candidates) {
    const clash = kept.some((k) => {
      const shared = Math.min(k.end, c.end) - Math.max(k.start, c.start) + 1;
      if (shared <= 0) return false;
      const union = Math.max(k.end, c.end) - Math.min(k.start, c.start) + 1;
      return shared / union > HEAVY_OVERLAP;
    });
    if (!clash) kept.push(c);
  }

  // 4. Chronological output.
  kept.sort((a, b) => a.start - b.start || a.days - b.days);
  return kept.map((c) => {
    const hols: { date: string; name: string }[] = [];
    for (let n = c.start; n <= c.end; n++) {
      const list = names.get(n);
      if (list) hols.push({ date: fromDayNum(n), name: list.join(" / ") });
    }
    return {
      start: fromDayNum(c.start),
      end: fromDayNum(c.end),
      days: c.days,
      leavesNeeded: c.leaves.length,
      leaveDates: c.leaves.map(fromDayNum),
      holidays: hols,
    };
  });
}
