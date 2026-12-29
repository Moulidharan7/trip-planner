/**
 * Ranking: hard filters → excluded Msg, then a weighted 0–100 score with reasons and warnings.
 */
import type { DataBundle, Destination, Festival, HighlightTag, Interest, Month, Msg, Query, Result, TravelEstimate } from "@kc/schema";
import { MONTHS_EN } from "./messages.ts";
import { estimateTravel, haversineKm, travelOptions, withRoads, type Origin } from "./travel.ts";

/**
 * Score weights (sum 100). Per query, some are scaled and the score is normalised again:
 * crowd ×2 in hidden-gems mode, travel ×1.5 → ×1 from 2 to 4 days (`shortTripFactor`),
 * utilisation ×1 → ×2 from 4 to 7 days (`longTripFactor`).
 */
export const WEIGHTS = {
  group: 17,
  season: 15,
  travel: 26,
  daysFit: 8,
  utilisation: 14,
  crowd: 8,
  interest: 10,
  multiLandscape: 2,
} as const;

/** Interests whose quality depends on the month, and the highlight tags that mark the right months. */
const SEASONAL_INTERESTS: Partial<Record<Interest, HighlightTag[]>> = {
  snow: ["snow", "skiing"],
  waterfalls: ["waterfalls", "monsoon"],
  wildlife: ["wildlife"],
  beach: ["beach-season"],
};

/** Hours from a launch metro within which long-weekend crowds are expected. */
const LW_CROWD_HOURS = 8;
/*
 * ---- Tuning knobs (Dec 2026 re-tune; targets are encoded in test/targets.test.ts) ----
 * Travel efficiency of the chosen leg (1 = effortless, may go down to −2) is
 *   1 − 2 × dayCost / days − hours burden − flight hassle − night-on-board penalty,
 * where the hours burden uses "felt" hours (night-train hours count only partly):
 *   HOUR_BURDEN × felt × min(1.5, 3 / days)  +  EXCESS_BURDEN × hours beyond comfortHours(days).
 * Everything that is a fixed cost per journey (flight fares and airport hassle, a night on board) is spread over
 * the trip length, so it hurts a weekend most and a 10-day trip least.
 */
/** Per felt one-way hour (2 days: 0.06/h, 3 days: 0.04/h, 7 days: 0.017/h). */
const HOUR_BURDEN = 0.04;
/** Extra per felt hour beyond the comfort budget – a soft cap that keeps weekend/3-day lists close to home. */
const EXCESS_BURDEN = 0.08;
/** One-way hours that feel proportionate: 2 days → 5 h, 3 → 7 h, 4 → 9 h, 5 → 11 h, 7 → 15 h, 10 → 21 h. */
export const comfortHours = (days: number) => 2 * Math.max(1, days) + 1;
/** Flight fares and hassle, spread over the trip: 2 days → 1.2, 3 → 0.83, 4 → 0.65, 5 → 0.54, 7 → 0.41, 10 → 0.32. */
const flightPenalty = (days: number) => 0.1 + 2.2 / Math.max(2, days);
/** A night on a bus or train is no hotel night – you arrive tired: 2 days → 0.5, 3 → 0.33, 5 → 0.2, 10 → 0.1. */
const nightPenalty = (days: number) => 1 / Math.max(2, days);
/** Hours of a night journey that one night's sleep covers; hours beyond it are daytime travel. */
const NIGHT_HOURS = 10;
/** Share of a night train's hours that still feels like travel: families with kids/seniors sleep worse on trains. */
const nightTrainFactor = (q: Pick<Query, "group" | "kids" | "seniors">) => (q.kids || q.seniors || q.group === "family" ? 0.7 : 0.6);
const hoursBurden = (hours: number, days: number) =>
  HOUR_BURDEN * hours * Math.min(1.5, 3 / Math.max(2, days)) + EXCESS_BURDEN * Math.max(0, hours - comfortHours(days));
/** Hours of a leg that still feel like travel (night-train hours count only partly). */
function feltHours(q: Pick<Query, "days" | "group" | "kids" | "seniors">, t: TravelEstimate): number {
  // sleeping in a berth is far less tiring than the same hours on a bus – but only for one night's worth of hours
  if (!(t.overnight && t.mode === "train")) return t.hours;
  return Math.min(t.hours, NIGHT_HOURS) * nightTrainFactor(q) + Math.max(0, t.hours - NIGHT_HOURS);
}

/**
 * Travel efficiency of one leg for this trip, 1 = effortless. It may go below 0 (down to −2) so a far-too-long
 * journey keeps counting against a place instead of tying with every other far place at 0.
 */
export function travelEfficiency(q: Pick<Query, "days" | "group" | "kids" | "seniors">, t: TravelEstimate): number {
  const eff =
    1 -
    (2 * t.dayCost) / Math.max(1, q.days) -
    hoursBurden(feltHours(q, t), q.days) -
    (t.mode === "flight" ? flightPenalty(q.days) : 0) -
    (t.overnight ? nightPenalty(q.days) : 0);
  return Math.max(-2, Math.min(1, eff));
}

/** On short trips the journey matters most: travel weight ×1.5 for 2 days, ×1.25 for 3, ×1 from 4 days. */
const shortTripFactor = (days: number) => Math.min(1.5, Math.max(1, 1 + (4 - days) / 4));
/** On long trips a place that can fill the days matters more: utilisation weight ×1 up to 4 days, ×2 from 7 days. */
const longTripFactor = (days: number) => Math.min(2, Math.max(1, 1 + (days - 4) / 3));
/** Crowd score in a peak month (1 = quiet): crowds are a warning and a moderate penalty, not a knockout. */
const PEAK_CROWD = 0.6;
/** Days-fit score with only the minimum days there ("tight", but the trip is still worth it); ideal days → 1. */
const TIGHT_DAYS_FIT = 0.8;
const MAX_REASONS = 5;
/** Season bonus when a festival at the destination falls in the travel month (≤ the smallest highlight bonus). */
export const FESTIVAL_BONUS = 0.1;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const monthName = (m: number) => MONTHS_EN[(m - 1 + 12) % 12]!;
const near = (m: number, d: number) => (((m - 1 + d) % 12) + 12) % 12 + 1;

/** Destination ids within ~8 h by road of any metro – cached per bundle. */
const nearMetroCache = new WeakMap<DataBundle, Set<string>>();
function nearMetroIds(data: DataBundle): Set<string> {
  let s = nearMetroCache.get(data);
  if (!s) {
    s = new Set();
    const metros = data.cities.filter((c) => c.metro);
    for (const d of data.destinations) {
      if (metros.some((c) => (estimateTravel(withRoads(c, data), d, "road", { overnightOK: false })?.hours ?? Infinity) <= LW_CROWD_HOURS)) {
        s.add(d.id);
      }
    }
    nearMetroCache.set(data, s);
  }
  return s;
}

/** Months (1–12) a festival touches from start to end, in calendar order (wraps the year; at most 12). */
export function festivalMonths(f: Pick<Festival, "start" | "end">): Month[] {
  let y = Number(f.start.slice(0, 4));
  let m = Number(f.start.slice(5, 7));
  const endY = Number(f.end.slice(0, 4));
  const endM = Number(f.end.slice(5, 7));
  const out: Month[] = [];
  while ((y < endY || (y === endY && m <= endM)) && out.length < 12) {
    if (!out.includes(m as Month)) out.push(m as Month);
    if (++m > 12) (m = 1), y++;
  }
  return out;
}

type FestivalIndex = Map<string, { festival: Festival; months: Month[] }[]>;
/** Festivals per destination id – cached per bundle. */
const festivalCache = new WeakMap<DataBundle, FestivalIndex>();
function festivalIndex(data: DataBundle): FestivalIndex {
  let idx = festivalCache.get(data);
  if (!idx) {
    idx = new Map();
    for (const festival of data.festivals ?? []) {
      const months = festivalMonths(festival);
      for (const id of festival.destinations) {
        const list = idx.get(id) ?? [];
        list.push({ festival, months });
        idx.set(id, list);
      }
    }
    festivalCache.set(data, idx);
  }
  return idx;
}

/** Resolve the trip origin (GPS point overrides the city's coordinates, keeps its airport) + its road legs. */
export function resolveOrigin(query: Query, data: DataBundle): Origin | undefined {
  const city = data.cities.find((c) => c.id === query.originId);
  if (query.originPoint) return withRoads({ ...query.originPoint, airport: city?.airport }, data);
  return city && withRoads(city, data);
}

interface Ctx {
  origin: Origin;
  nearMetro: Set<string>;
  /** Festivals per destination id (optional – bundles without festivals simply get no festival reason). */
  festivals?: FestivalIndex;
}

/** Score one destination for a query (always returns a Result; `excluded` set if a hard filter fails). */
export function scoreDestination(q: Query, d: Destination, ctx: Ctx): Result {
  const m = q.month as Month;
  const month = monthName(m);
  const mp = { month, monthNum: m };
  const reasons: Msg[] = [];
  const warnings: Msg[] = [];
  const failures: Msg[] = [];

  /* ---- travel ---- */
  const [minDays, idealDays] = d.days;
  // best option first: one that leaves the minimum days there, then the least tiring for this trip
  const fitsDays = (t: TravelEstimate) => q.days - 2 * t.dayCost >= minDays;
  const options = travelOptions(ctx.origin, d, q.modes.length ? q.modes : ["road", "train", "flight"], q.overnightOK)
    .map((t) => ({ t, eff: travelEfficiency(q, t) }))
    .sort((a, b) => Number(fitsDays(b.t)) - Number(fitsDays(a.t)) || b.eff - a.eff)
    .map((x) => x.t);
  // No allowed mode: still show the road estimate in "Why not X?" so the card has numbers.
  const travel = options[0] ?? estimateTravel(ctx.origin, d, "road", { overnightOK: q.overnightOK }) ?? {
    mode: "flight" as const,
    hours: 0,
    km: 0,
    overnight: false,
    dayCost: 0,
  };
  const daysThere = Math.max(0, q.days - 2 * travel.dayCost);

  /* ---- hard filters ---- */
  // radius first: when a place is out of range, that's the reason the user cares about
  if (q.maxKm && q.maxKm > 0) {
    const km = Math.round(haversineKm(ctx.origin, d));
    if (km > q.maxKm) failures.push({ code: "excl.tooFar", params: { km, max: q.maxKm } });
  }
  if (q.landscapes.length && !q.landscapes.some((l) => d.cat.includes(l))) failures.push({ code: "excl.landscape" });
  const hard = d.closures.find((c) => c.hard && c.months.includes(m));
  if (hard) failures.push({ code: "excl.closed", params: { ...mp, reason: hard.reason } });
  if ((q.kids || q.seniors) && d.stayAltitudeM > 3000) failures.push({ code: "excl.altitude", params: { m: d.stayAltitudeM } });
  if (q.budget !== undefined && d.budget > q.budget) failures.push({ code: "excl.budget" });
  if (!options.length) failures.push({ code: "excl.noMode" });
  else if (daysThere < minDays) failures.push({ code: "excl.days", params: { min: minDays, have: daysThere } });

  /* ---- group fit ---- */
  const fits = [d.fit[q.group]];
  if (q.kids) fits.push(d.fit.kids);
  if (q.seniors) fits.push(d.fit.seniors);
  const group = fits.reduce((a, b) => a + b, 0) / fits.length / 5;

  /* ---- season ---- */
  const inBest = d.best.includes(m);
  const shoulder = !inBest && (d.best.includes(near(m, -1)) || d.best.includes(near(m, 1)));
  const highlights = d.highlights.filter((h) => h.months.includes(m));
  let season = inBest ? 0.9 : shoulder ? 0.55 : 0.3;
  if (highlights.length) season += inBest ? 0.1 : 0.3;
  // a festival in the travel month: small bonus, unless a festival highlight already counted for this month
  const festival = ctx.festivals?.get(d.id)?.find((x) => x.months.includes(m))?.festival;
  const festivalHighlight = highlights.some((h) => h.tag === "festival");
  if (festival && !festivalHighlight) season += FESTIVAL_BONUS;
  const soft = d.closures.find((c) => !c.hard && c.months.includes(m));
  if (soft) season -= 0.3;
  season = clamp01(season);

  /* ---- travel efficiency, days fit, utilisation ---- */
  const travelEff = travelEfficiency(q, travel);
  const tooFar = feltHours(q, travel) > comfortHours(q.days);
  const daysFit =
    daysThere < minDays
      ? 0
      : daysThere >= idealDays || idealDays === minDays
        ? 1
        : TIGHT_DAYS_FIT + ((1 - TIGHT_DAYS_FIT) * (daysThere - minDays)) / (idealDays - minDays);
  // share of the days there the place can fill, squared: idle days hurt more the bigger their share of the trip
  const utilisation = daysThere <= idealDays + 1 ? 1 : clamp01((idealDays + 1) / daysThere) ** 2;

  /* ---- crowd ---- */
  const isPeak = d.peak.includes(m);
  const lwCrowd = !!q.longWeekend && ctx.nearMetro.has(d.id);
  let crowd = (isPeak ? PEAK_CROWD : 1) - (lwCrowd ? 0.3 : 0);
  if (q.hiddenGems) crowd = 0.5 * crowd + 0.5 * (1 - Math.min(1, d.peak.length / 6));
  crowd = clamp01(crowd);

  /* ---- interests ---- */
  const matched: Interest[] = [];
  let interest = 0.5; // neutral when no interests picked
  if (q.interests.length) {
    let sum = 0;
    for (const i of q.interests) {
      const has = d.interests.includes(i) || (i === "beach" && d.cat.includes("beach"));
      if (!has) continue;
      const tags = SEASONAL_INTERESTS[i];
      const tagged = tags ? d.highlights.filter((h) => tags.includes(h.tag)) : [];
      if (tagged.length && !tagged.some((h) => h.months.includes(m))) {
        sum += 0.4;
        warnings.push({ code: `warn.interestSeason.${i}`, params: mp });
      } else {
        sum += 1;
        matched.push(i);
      }
    }
    interest = sum / q.interests.length;
  }

  const multi = clamp01((d.cat.length - 1) / 2);

  /* ---- score ---- */
  const w = {
    ...WEIGHTS,
    crowd: q.hiddenGems ? WEIGHTS.crowd * 2 : WEIGHTS.crowd,
    travel: WEIGHTS.travel * shortTripFactor(q.days),
    utilisation: WEIGHTS.utilisation * longTripFactor(q.days),
  };
  const total =
    w.group * group +
    w.season * season +
    w.travel * travelEff +
    w.daysFit * daysFit +
    w.utilisation * utilisation +
    w.crowd * crowd +
    w.interest * interest +
    w.multiLandscape * multi;
  const wsum = Object.values(w).reduce((a, b) => a + b, 0);
  const score = Math.max(0, Math.round((100 * total) / wsum));

  /* ---- reasons (most persuasive first) ---- */
  if (inBest) reasons.push({ code: "reason.season.best", params: mp });
  // the named festival replaces a generic festival highlight ("Pushkar Camel Fair happens in Nov")
  if (festival) reasons.push({ code: "reason.festival", params: { name: festival.name, ...mp } });
  for (const h of highlights.filter((h) => !(festival && h.tag === "festival")).slice(0, 1))
    reasons.push({ code: "reason.highlight", params: { text: h.text } });
  if (d.fit[q.group] >= 4) reasons.push({ code: `reason.group.${q.group}` });
  if (q.kids && d.fit.kids >= 4) reasons.push({ code: "reason.kids" });
  if (q.seniors && d.fit.seniors >= 4) reasons.push({ code: "reason.seniors" });
  if (options.length) {
    if (travel.overnight) reasons.push({ code: `reason.travel.overnight.${travel.mode}`, params: { hours: travel.hours } });
    else if (travel.dayCost <= 0.5) reasons.push({ code: `reason.travel.${travel.mode}`, params: { hours: travel.hours } });
  }
  for (const i of matched.slice(0, 2)) reasons.push({ code: `reason.interest.${i}` });
  if (q.hiddenGems && d.peak.length <= 3) reasons.push({ code: "reason.hiddenGem" });
  if (!isPeak && !lwCrowd && (inBest || q.hiddenGems)) reasons.push({ code: "reason.quiet", params: mp });
  if (daysThere >= idealDays && utilisation === 1) reasons.push({ code: "reason.daysFit", params: { ideal: idealDays } });
  if (d.cat.length >= 2) reasons.push({ code: "reason.multiLandscape" });

  /* ---- warnings (most important first) ---- */
  const alt = d.stayAltitudeM;
  if ((q.kids || q.seniors) && alt > 2500 && alt <= 3000) warnings.unshift({ code: "warn.altitude", params: { m: alt } });
  if (alt > 3000) warnings.unshift({ code: "warn.altitudeAcclimatise", params: { m: alt } });
  if (soft) warnings.push({ code: "warn.closure.soft", params: { ...mp, reason: soft.reason } });
  if (d.permits) warnings.push({ code: "warn.permit", params: { text: d.permits } });
  if (options.length && travel.mode !== "road" && d.remote >= 1) warnings.push({ code: "warn.remote", params: { days: d.remote } });
  if (!inBest && !highlights.length) warnings.push(shoulder ? { code: "warn.season.shoulder" } : { code: "warn.offSeason", params: mp });
  if (isPeak) warnings.push({ code: "warn.peak", params: mp });
  if (lwCrowd) warnings.push({ code: "warn.longWeekendCrowd" });
  if (options.length && ((!travel.overnight && travel.dayCost >= 1) || tooFar)) warnings.push({ code: "warn.longTravel", params: { hours: travel.hours } });
  if (daysThere >= minDays && daysThere < idealDays) warnings.push({ code: "warn.tight", params: { have: daysThere, ideal: idealDays } });
  if (utilisation < 0.6) warnings.push({ code: "warn.tooLong", params: { ideal: idealDays } });
  if (d.fit[q.group] <= 2) warnings.push({ code: `warn.group.${q.group}` });
  if (q.kids && d.fit.kids <= 2) warnings.push({ code: "warn.kids" });
  if (q.seniors && d.fit.seniors <= 2) warnings.push({ code: "warn.seniors" });

  const result: Result = {
    id: d.id,
    score,
    travel,
    options,
    reasons: reasons.slice(0, MAX_REASONS),
    // other failed filters are listed first so "Why not X?" shows every blocker
    warnings: [...failures.slice(1), ...warnings],
    daysThere,
  };
  if (failures[0]) result.excluded = failures[0];
  return result;
}

const byRank = (a: Result, b: Result) =>
  Number(!!a.excluded) - Number(!!b.excluded) || b.score - a.score || a.travel.hours - b.travel.hours || a.id.localeCompare(b.id);

/** Rank all destinations. Sorted best first; excluded ones omitted unless includeExcluded (then listed last). */
export function rankAll(query: Query, data: DataBundle, opts: { includeExcluded?: boolean } = {}): Result[] {
  const origin = resolveOrigin(query, data);
  if (!origin) return [];
  const ctx: Ctx = { origin, nearMetro: query.longWeekend ? nearMetroIds(data) : new Set(), festivals: festivalIndex(data) };
  const out: Result[] = [];
  for (const d of data.destinations) {
    const r = scoreDestination(query, d, ctx);
    if (opts.includeExcluded || !r.excluded) out.push(r);
  }
  return out.sort(byRank);
}

/** Explain one destination (including hard-filter failures). */
export function explainOne(query: Query, data: DataBundle, destinationId: string): Result | undefined {
  const d = data.destinations.find((x) => x.id === destinationId);
  const origin = resolveOrigin(query, data);
  if (!d || !origin) return undefined;
  return scoreDestination(query, d, {
    origin,
    nearMetro: query.longWeekend ? nearMetroIds(data) : new Set(),
    festivals: festivalIndex(data),
  });
}
