/**
 * Long-weekends helpers shared by the page (build time) and the planner island (browser):
 * locale date formatting (UTC, no time-zone surprises), holiday-name translation, results links, prefs.
 */
import type { LongWeekend, StateCode, WeeklyOff } from "@kc/schema";
import { href, t, type Lang } from "../../i18n";

/** States offered in the planner: central list + the 7 states of the 8 launch metros. */
export const LW_STATES: ("" | StateCode)[] = ["", "DL", "GJ", "KA", "MH", "TN", "TG", "WB"];
export const WEEKLY_OFFS: WeeklyOff[] = ["sat-sun", "sun", "2nd-4th-sat"];
export const MAX_LEAVES = 3;

export interface Prefs {
  state: "" | StateCode;
  weeklyOff: WeeklyOff;
  maxLeaves: number;
  restricted: boolean;
}
export const DEFAULT_PREFS: Prefs = { state: "", weeklyOff: "sat-sun", maxLeaves: 2, restricted: false };

/** Prefs → short URL params (shareable): s=TN&w=sun&l=2&r=1. Defaults are omitted. */
export function prefsToSearch(p: Prefs): string {
  const q = new URLSearchParams();
  if (p.state) q.set("s", p.state);
  if (p.weeklyOff !== DEFAULT_PREFS.weeklyOff) q.set("w", p.weeklyOff);
  if (p.maxLeaves !== DEFAULT_PREFS.maxLeaves) q.set("l", String(p.maxLeaves));
  if (p.restricted) q.set("r", "1");
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Parse prefs from URL params / stored JSON, ignoring anything invalid. */
export function sanitizePrefs(raw: Partial<Record<keyof Prefs, unknown>>): Partial<Prefs> {
  const out: Partial<Prefs> = {};
  if (typeof raw.state === "string" && (LW_STATES as string[]).includes(raw.state)) out.state = raw.state as Prefs["state"];
  if (typeof raw.weeklyOff === "string" && (WEEKLY_OFFS as string[]).includes(raw.weeklyOff))
    out.weeklyOff = raw.weeklyOff as WeeklyOff;
  const l = Number(raw.maxLeaves);
  if (raw.maxLeaves !== undefined && raw.maxLeaves !== null && Number.isInteger(l) && l >= 0 && l <= MAX_LEAVES)
    out.maxLeaves = l;
  if (raw.restricted !== undefined) out.restricted = raw.restricted === true || raw.restricted === "1";
  return out;
}

export function prefsFromSearch(search: string): Partial<Prefs> {
  const q = new URLSearchParams(search);
  return sanitizePrefs({
    state: q.get("s") ?? undefined,
    weeklyOff: q.get("w") ?? undefined,
    maxLeaves: q.get("l") ?? undefined,
    restricted: q.get("r") ?? undefined,
  });
}

/* ------------------------------ dates ------------------------------ */

const LOCALES: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", ta: "ta-IN" };
const fmtCache = new Map<string, Intl.DateTimeFormat>();
const DAY_MS = 86_400_000;

export const parseDate = (d: string) => new Date(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(parseDate(d).getTime() + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / DAY_MS);

/** Format a YYYY-MM-DD date in the page language (UTC so the day never shifts). */
export function fmtDate(lang: Lang, d: string, opts: Intl.DateTimeFormatOptions): string {
  const key = `${lang}|${JSON.stringify(opts)}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALES[lang], { timeZone: "UTC", ...opts });
    fmtCache.set(key, f);
  }
  return f.format(parseDate(d));
}

/** "Sat, 23 Jan" */
export const fmtDay = (lang: Lang, d: string) => fmtDate(lang, d, { weekday: "short", day: "numeric", month: "short" });
/** "23 Jan" */
export const fmtShort = (lang: Lang, d: string) => fmtDate(lang, d, { day: "numeric", month: "short" });
/** "January" */
export const fmtMonth = (lang: Lang, d: string) => fmtDate(lang, d, { month: "long" });
/** "Sat, 23 Jan – Tue, 26 Jan" */
export const fmtRange = (lang: Lang, a: string, b: string) => `${fmtDay(lang, a)} – ${fmtDay(lang, b)}`;
/** "23–26 Jan" or "30 Jan – 2 Feb" */
export function fmtRangeShort(lang: Lang, a: string, b: string): string {
  if (a.slice(0, 7) === b.slice(0, 7)) return `${fmtDate(lang, a, { day: "numeric" })}–${fmtShort(lang, b)}`;
  return `${fmtShort(lang, a)} – ${fmtShort(lang, b)}`;
}

/** Today's date (device local time) as YYYY-MM-DD. */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ------------------------------ labels ----------------------------- */

/** Translate a holiday name (names joined with " / " are translated part by part; unknown → English). */
export function holidayName(lang: Lang, name: string): string {
  const parts = name.split(" / ").map((part) => {
    const key = `hol.${part}`;
    const s = t(lang, key);
    return s === key ? part : s;
  });
  return [...new Set(parts)].join(" / "); // e.g. Ganesh Chaturthi + Vinayakar Chathurthi in Tamil

}

export const stateName = (lang: Lang, s: "" | StateCode) => t(lang, `lw.state.${s || "central"}`);

/** "Take 2 leaves → get 5 days off" / "No leave needed" */
export function leaveBadge(lang: Lang, w: Pick<LongWeekend, "leavesNeeded" | "days">): string {
  if (w.leavesNeeded === 0) return t(lang, "lw.noLeave");
  return t(lang, w.leavesNeeded === 1 ? "lw.take1" : "lw.takeN", { n: w.leavesNeeded, days: w.days });
}

/** "1 leave → 4 days" (compact, for the card badge and summaries) */
export function leaveShort(lang: Lang, w: Pick<LongWeekend, "leavesNeeded" | "days">): string {
  if (w.leavesNeeded === 0) return t(lang, "lw.short0", { days: w.days });
  return t(lang, w.leavesNeeded === 1 ? "lw.short1" : "lw.shortN", { n: w.leavesNeeded, days: w.days });
}

/** Results link for a window: /results?c=<city>&d=<days>&m=<month>&lw=1 */
export function resultsHref(lang: Lang, cityId: string, w: Pick<LongWeekend, "start" | "days">): string {
  const m = Number(w.start.slice(5, 7));
  return `${href("/results", lang)}?c=${encodeURIComponent(cityId)}&d=${w.days}&m=${m}&lw=1`;
}

/** Best leave hack: most days per leave, then the longest. */
export function bestHack(windows: LongWeekend[]): LongWeekend | undefined {
  return windows
    .filter((w) => w.leavesNeeded > 0)
    .sort((a, b) => b.days / b.leavesNeeded - a.days / a.leavesNeeded || b.days - a.days)[0];
}

/* ---------------------------- storage ------------------------------ */

/** City id saved by the finder (localStorage "kc.city"); tolerates JSON-encoded strings. */
export function readSavedCity(): string | undefined {
  try {
    const raw = localStorage.getItem("kc.city");
    if (!raw) return undefined;
    if (raw.startsWith('"') || raw.startsWith("{")) {
      const v = JSON.parse(raw) as unknown;
      if (typeof v === "string") return v;
      if (v && typeof v === "object" && "id" in v && typeof v.id === "string") return v.id;
      return undefined;
    }
    return raw;
  } catch {
    return undefined;
  }
}

export function saveCity(id: string) {
  try {
    localStorage.setItem("kc.city", id);
  } catch {
    /* private mode – ignore */
  }
}

const PREFS_KEY = "kc.lw";
export function readSavedPrefs(): Partial<Prefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? sanitizePrefs(JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
