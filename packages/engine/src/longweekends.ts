/**
 * Long weekends + leave bridges. Owned by the long-weekends worker.
 * Re-exported from index.ts – keep the signature stable.
 */
import type { Holiday, LongWeekend, StateCode, WeeklyOff } from "@kc/schema";

export interface LongWeekendOptions {
  /** Only windows starting on/after this date (YYYY-MM-DD). */
  from?: string;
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

/** Find long weekends and "take N leaves, get M days" bridges. */
export function findLongWeekends(holidays: Holiday[], opts: LongWeekendOptions): LongWeekend[] {
  // NAIVE STUB – engine worker replaces.
  void holidays;
  void opts;
  return [];
}

