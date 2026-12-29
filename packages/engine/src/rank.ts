/**
 * Ranking: hard filters → excluded Msg, then a weighted 0–100 score with reasons and warnings.
 */
import type { DataBundle, Destination, Festival, HighlightTag, Interest, Month, Msg, Query, Result } from "@kc/schema";
import { MONTHS_EN } from "./messages.ts";
import { estimateTravel, travelOptions, withRoads, type Origin } from "./travel.ts";

/** Score weights (sum 100; hidden-gems mode doubles crowd, then the score is normalised). */
export const WEIGHTS = {
  group: 20,
  season: 18,
  travel: 22,
  daysFit: 10,
  utilisation: 8,
  crowd: 10,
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
/** Flights cost more and add airport hassle – a small travel-efficiency penalty keeps nearby drives ahead. */
const FLIGHT_PENALTY = 0.2;
/**
 * Hours on the road/rail still tire people even when an overnight leg saves daytime.
 * Penalty per one-way hour, scaled up for short trips (a 12 h overnight bus is fine for a week,
 * not for a weekend): 2-day trip → 12 h costs ~0.48, 2 h costs ~0.08; 7-day trip → 12 h ≈ 0.18.
 */
const HOUR_BURDEN = 0.027;
/** A journey longer than this is more than one night on board. */
const ONE_NIGHT_HOURS = 12;
/** Share of a night train's hours that still feels like travel: families with kids/seniors sleep worse on trains. */
const nightTrainFactor = (q: Pick<Query, "group" | "kids" | "seniors">) => (q.kids || q.seniors || q.group === "family" ? 0.7 : 0.5);
const hoursBurden = (hours: number, days: number) => HOUR_BURDEN * hours * Math.min(1.5, 3 / Math.max(2, days));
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
  const options = travelOptions(ctx.origin, d, q.modes.length ? q.modes : ["road", "train", "flight"], q.overnightOK);
  // No allowed mode: still show the road estimate in "Why not X?" so the card has numbers.
  const travel = options[0] ?? estimateTravel(ctx.origin, d, "road", { overnightOK: q.overnightOK }) ?? {
    mode: "flight" as const,
    hours: 0,
    km: 0,
    overnight: false,
    dayCost: 0,
  };
  const daysThere = Math.max(0, q.days - 2 * travel.dayCost);
  const [minDays, idealDays] = d.days;

  /* ---- hard filters ---- */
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
  const travelEff = clamp01(
    1 -
      (2 * travel.dayCost) / Math.max(1, q.days) -
      // sleeping on a night train is far less tiring than the same hours on a bus
      // (on short trips only when the whole journey fits in about one night)
      hoursBurden(
        travel.overnight && travel.mode === "train" && (q.days > 3 || travel.hours <= ONE_NIGHT_HOURS)
          ? travel.hours * nightTrainFactor(q)
          : travel.hours,
        q.days,
      ) -
      (travel.mode === "flight" ? FLIGHT_PENALTY : 0),
  );
  const daysFit =
    daysThere < minDays ? 0 : daysThere >= idealDays || idealDays === minDays ? 1 : 0.5 + (0.5 * (daysThere - minDays)) / (idealDays - minDays);
  const utilisation = daysThere <= idealDays + 1 ? 1 : clamp01((idealDays + 1) / daysThere);

  /* ---- crowd ---- */
  const isPeak = d.peak.includes(m);
  const lwCrowd = !!q.longWeekend && ctx.nearMetro.has(d.id);
  let crowd = (isPeak ? 0.5 : 1) - (lwCrowd ? 0.3 : 0);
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
  const w = { ...WEIGHTS, crowd: q.hiddenGems ? WEIGHTS.crowd * 2 : WEIGHTS.crowd };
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
  const score = Math.round((100 * total) / wsum);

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
  if (options.length && !travel.overnight && travel.dayCost >= 1) warnings.push({ code: "warn.longTravel", params: { hours: travel.hours } });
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
