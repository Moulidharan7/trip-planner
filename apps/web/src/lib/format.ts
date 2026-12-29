/**
 * Client-safe formatting helpers for islands. Deliberately does NOT import ../i18n (that module bundles
 * every locale); pages pass a per-language string dict (see components/ui/strings.ts) and islands use makeT().
 */
import * as engine from "@kc/engine";
import type { Msg, PlaceType, Query, Result, TravelEstimate } from "@kc/schema";
import type { TravelBand } from "../components/map/WeekendMap";

export type Lang = "en" | "hi" | "ta";
export type Dict = Record<string, string>;
export type Params = Record<string, string | number>;
export type Tr = (key: string, params?: Params) => string;

const fill = (s: string, params?: Params) =>
  params ? s.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`)) : s;

/** Translator over a pre-picked dict. Missing keys return the key itself (like i18n.t). */
export function makeT(dict: Dict): Tr {
  return (key, params) => fill(dict[key] ?? key, params);
}

/** English engine templates, once the engine exports them (read defensively – stubs may not have it). */
const ENGINE_EN: Dict = (engine as unknown as { ENGINE_MESSAGES_EN?: Dict }).ENGINE_MESSAGES_EN ?? {};

/** Params whose values are enum codes we can translate (month numbers, group, landscape, …). */
function localiseParams(tr: Tr, dict: Dict, params?: Params): Params | undefined {
  if (!params) return params;
  const out: Params = {};
  for (const [k, v] of Object.entries(params)) {
    let s: string | number = v;
    if (k.startsWith("month") && typeof v === "number" && v >= 1 && v <= 12) s = tr(`month.${v}`);
    else if (typeof v === "string") {
      for (const prefix of ["finder.group.", "finder.land.", "finder.int.", "finder.mode."]) {
        if (dict[prefix + v]) {
          s = dict[prefix + v]!;
          break;
        }
      }
    }
    out[k] = s;
  }
  // engine sends month: "Jan" (English) + monthNum: 1 – templates use {month}, so localise it
  const mn = params.monthNum;
  if (typeof mn === "number" && mn >= 1 && mn <= 12) out.month = tr(`month.${mn}`);
  return out;
}

/** Translate an engine Msg: lang dict → engine English template → readable code. */
export function msgText(dict: Dict, lang: Lang, msg: Msg): string {
  const tr = makeT(dict);
  const params = localiseParams(tr, dict, msg.params);
  const tpl = (lang === "en" ? ENGINE_EN[msg.code] ?? dict[msg.code] : dict[msg.code] ?? ENGINE_EN[msg.code]) ?? undefined;
  if (tpl) return fill(tpl, params);
  // unknown code: "reason.season.best" → "season best" (+ params) – never show raw dotted codes
  const words = msg.code.split(".").slice(1).join(" ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  const extra = params ? Object.values(params).join(", ") : "";
  return extra ? `${words}: ${extra}` : words;
}

/** Itinerary item: place items carry the place name; travel/leisure items carry a message code. */
export function itemText(dict: Dict, lang: Lang, item: { kind: string; text: string }): string {
  return item.kind === "place" ? item.text : msgText(dict, lang, { code: item.text });
}

/** "~5 h", "~1.5 h", "~13 h" */
export function fmtHours(h: number): string {
  const r = h < 10 ? Math.round(h * 2) / 2 : Math.round(h);
  return String(r);
}

/** Weekend-map band from the best travel option. A flight gets its own band (never "4–8 h" with drives). */
export function travelBand(r: Pick<Result, "travel" | "options">): TravelBand {
  if (r.travel.mode === "flight") return "flight";
  if (r.travel.hours <= 4) return "4h";
  if (r.travel.hours <= 8) return "8h";
  if (r.travel.overnight || r.options.some((o) => o.overnight)) return "overnight";
  return "far";
}

/** "~5 h drive · overnight train possible" */
export function travelLine(tr: Tr, r: Pick<Result, "travel" | "options">): string {
  const parts = [tr(`results.travel.${r.travel.mode}`, { h: fmtHours(r.travel.hours) })];
  const night = r.options.find((o) => o.overnight && o !== r.travel && !(o.mode === r.travel.mode && r.travel.overnight));
  if (r.travel.overnight) parts[0] += ` (${tr("results.overnight")})`;
  if (night) parts.push(tr(`results.overnightPossible.${night.mode}`));
  return parts.join(" · ");
}

/** One travel option, e.g. "Train · ~11 h · ~620 km · overnight". */
export function optionLine(tr: Tr, o: TravelEstimate): string {
  const bits = [tr(`finder.mode.${o.mode}`), tr("common.hours", { n: fmtHours(o.hours) }), tr("common.km", { n: o.km })];
  if (o.overnight) bits.push(tr("results.overnight"));
  return bits.join(" · ");
}

/**
 * Wikimedia Commons thumbnail of a given width. Handles both thumb URLs (…/thumb/a/ab/F.jpg/1280px-F.jpg)
 * and original file URLs (…/commons/a/ab/F.jpg). Uses Wikimedia's standard thumbnail steps
 * (330, 500, 960, 1280) – non-standard widths may be throttled.
 */
export function thumbUrl(url: string | undefined, width: 330 | 500 | 960 | 1280 = 330): string | undefined {
  if (!url) return undefined;
  const clean = url.split("?")[0]!;
  if (/\/\d+px-/.test(clean)) return clean.replace(/\/\d+px-/, `/${width}px-`);
  const m = clean.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/);
  if (!m) return clean;
  const [, base, a, ab, file] = m;
  return `${base}/thumb/${a}/${ab}/${file}/${width}px-${file}${/\.tiff?$/i.test(file!) ? ".jpg" : ""}`;
}

/** Emoji for a place type (destination page + itinerary). */
export const PLACE_EMOJI: Record<PlaceType, string> = {
  Garden: "🌷",
  Lake: "🛶",
  Viewpoint: "🔭",
  Experience: "✨",
  Waterfall: "💦",
  Nature: "🌿",
  Museum: "🏛️",
  Wildlife: "🐘",
  Heritage: "🏯",
  Temple: "🛕",
  Culture: "🎭",
  Adventure: "🧗",
  Shopping: "🛍️",
  Food: "🍛",
  Beach: "🏖️",
  Fort: "🏰",
  Palace: "👑",
  Island: "🏝️",
  Cave: "🕳️",
  Dam: "🌊",
};

/** Language-prefixed path (client-side twin of i18n.href). */
export function langHref(path: string, lang: Lang): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return lang === "en" ? p : `/${lang}${p === "/" ? "" : p}`;
}

/** "Bengaluru · 3 days · Jan · Family + kids" */
export function querySummary(tr: Tr, q: Query, cityName: string): string {
  const who = [tr(`finder.group.${q.group}`)];
  if (q.kids) who.push(tr("finder.kids"));
  if (q.seniors) who.push(tr("finder.seniors"));
  return [
    cityName,
    q.maxKm ? tr("finder.radius.within", { km: q.maxKm }) : "",
    tr(q.days === 1 ? "common.day" : "common.days", { n: q.days }),
    tr(`month.${q.month}`),
    who.join(" + "),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Start point for headings ("Trip ideas from …"): the town / near-label if any, else the curated city name. */
export const originName = (cityName: string, place?: { label: string } | null) => place?.label || cityName;

/**
 * Start point for summary lines: "📍 Near Whitefield, Bengaluru" for a GPS origin, else originName().
 * `nearKey` is a template with {place} (islands get different dicts: finder.city.near / dest.near).
 */
export function originText(tr: Tr, cityName: string, place?: { label: string; me: boolean } | null, nearKey = "finder.city.near"): string {
  const name = originName(cityName, place);
  return place?.me ? tr(nearKey, { place: name }) : name;
}

/** Clamp long Commons author strings for display. */
export const shortAuthor = (s: string) => (s.length > 60 ? `${s.slice(0, 57).trim()}…` : s);

/** State / UT names (proper nouns – kept in English in every language). */
export const STATE_NAMES: Record<string, string> = {
  AN: "Andaman & Nicobar", AP: "Andhra Pradesh", AR: "Arunachal Pradesh", AS: "Assam", BR: "Bihar",
  CH: "Chandigarh", CG: "Chhattisgarh", DL: "Delhi", GA: "Goa", GJ: "Gujarat", HP: "Himachal Pradesh",
  HR: "Haryana", JH: "Jharkhand", JK: "Jammu & Kashmir", KA: "Karnataka", KL: "Kerala", LA: "Ladakh",
  LD: "Lakshadweep", MH: "Maharashtra", ML: "Meghalaya", MN: "Manipur", MP: "Madhya Pradesh", MZ: "Mizoram",
  NL: "Nagaland", OR: "Odisha", PB: "Punjab", PY: "Puducherry", RJ: "Rajasthan", SK: "Sikkim", TG: "Telangana",
  TN: "Tamil Nadu", TR: "Tripura", UK: "Uttarakhand", UP: "Uttar Pradesh", WB: "West Bengal",
  DD: "Dadra & Nagar Haveli and Daman & Diu",
};

/** "2", "1.5" – days can be fractional after travel. */
export const fmtDays = (n: number) => String(Math.round(n * 2) / 2);

export const MODE_EMOJI: Record<"road" | "train" | "flight", string> = { road: "🚗", train: "🚆", flight: "✈️" };
