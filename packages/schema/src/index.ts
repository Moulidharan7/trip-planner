/**
 * @kc/schema – the single shared contract for data, engine, web and worker.
 * Every curated YAML file is validated against these Zod schemas in CI.
 * Change this file only via the lead (it is the contract all workers build against).
 */
import { z } from "zod";

/* ----------------------------- enums ----------------------------- */

export const LANDSCAPES = ["hills", "beach", "forest", "desert", "backwaters", "plains"] as const;
export const Landscape = z.enum(LANDSCAPES);
export type Landscape = z.infer<typeof Landscape>;

export const INTERESTS = [
  "snow",
  "waterfalls",
  "pilgrimage",
  "wildlife",
  "heritage",
  "adventure",
  "beach",
  "food",
  "relax",
  "trekking",
  "nightlife",
] as const;
export const Interest = z.enum(INTERESTS);
export type Interest = z.infer<typeof Interest>;

export const GROUPS = ["family", "friends", "couple", "solo"] as const;
export const Group = z.enum(GROUPS);
export type Group = z.infer<typeof Group>;

export const HIGHLIGHT_TAGS = [
  "snow",
  "monsoon",
  "waterfalls",
  "blooms",
  "wildlife",
  "festival",
  "clear-views",
  "fireflies",
  "rafting",
  "skiing",
  "beach-season",
] as const;
export const HighlightTag = z.enum(HIGHLIGHT_TAGS);
export type HighlightTag = z.infer<typeof HighlightTag>;

export const PLACE_TYPES = [
  "Garden",
  "Lake",
  "Viewpoint",
  "Experience",
  "Waterfall",
  "Nature",
  "Museum",
  "Wildlife",
  "Heritage",
  "Temple",
  "Culture",
  "Adventure",
  "Shopping",
  "Food",
  "Beach",
  "Fort",
  "Palace",
  "Island",
  "Cave",
  "Dam",
] as const;
export const PlaceType = z.enum(PLACE_TYPES);
export type PlaceType = z.infer<typeof PlaceType>;

/** Two-letter state / UT codes used across the app. */
export const STATE_CODES = [
  "AN", "AP", "AR", "AS", "BR", "CH", "CG", "DL", "GA", "GJ", "HP", "HR", "JH", "JK", "KA", "KL",
  "LA", "LD", "MH", "ML", "MN", "MP", "MZ", "NL", "OR", "PB", "PY", "RJ", "SK", "TG", "TN", "TR",
  "UK", "UP", "WB", "DD",
] as const;
export const StateCode = z.enum(STATE_CODES);
export type StateCode = z.infer<typeof StateCode>;

/* ---------------------------- helpers ---------------------------- */

export const Month = z.number().int().min(1).max(12);
export type Month = z.infer<typeof Month>;
const Score05 = z.number().int().min(0).max(5);
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase-kebab-case id");
/** Rough India bounding box – catches swapped lat/lng and typos. */
const Lat = z.number().min(6).max(37.5);
const Lng = z.number().min(68).max(97.5);
const Url = z.string().url();

/* --------------------------- destination -------------------------- */

export const Place = z.object({
  name: z.string().min(2),
  type: PlaceType,
  desc: z.string().min(5),
});
export type Place = z.infer<typeof Place>;

export const Highlight = z.object({
  months: z.array(Month).min(1),
  tag: HighlightTag,
  text: z.string().min(3),
});
export type Highlight = z.infer<typeof Highlight>;

export const Closure = z.object({
  months: z.array(Month).min(1),
  reason: z.string().min(3),
  /** hard = destination not reachable/meaningful (e.g. Spiti in winter); soft = parts closed. */
  hard: z.boolean().default(false),
});
export type Closure = z.infer<typeof Closure>;

export const Hub = z.object({
  /** IATA code for airports, station name for railheads. */
  code: z.string().min(2),
  name: z.string().min(2),
  /** Road hours from the hub to the destination. */
  driveHours: z.number().min(0).max(24),
});
export type Hub = z.infer<typeof Hub>;

export const Photo = z.object({
  url: Url,
  /** Commons file page – required for attribution. */
  page: Url,
  author: z.string(),
  licence: z.string(),
});
export type Photo = z.infer<typeof Photo>;

export const Destination = z.object({
  id: Slug,
  name: z.string().min(2),
  state: StateCode,
  lat: Lat,
  lng: Lng,
  cat: z.array(Landscape).min(1),
  interests: z.array(Interest).min(1),
  /** 0–5 suitability. kids / seniors drive the "with kids" / "with seniors" toggles. */
  fit: z.object({
    family: Score05,
    friends: Score05,
    couple: Score05,
    solo: Score05,
    kids: Score05,
    seniors: Score05,
  }),
  /** Best months to visit (curated – beats raw climate for snow/monsoon/wildlife seasons). */
  best: z.array(Month).min(1),
  /** Crowded months (school holidays, peak season). */
  peak: z.array(Month).default([]),
  highlights: z.array(Highlight).default([]),
  closures: z.array(Closure).default([]),
  /** [minimum, ideal] days at the destination itself. */
  days: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  /** 1 budget-friendly · 2 moderate · 3 premium (a tier, never a price). */
  budget: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** Altitude where you sleep (metres) – drives mountain-sickness warnings. */
  stayAltitudeM: z.number().int().min(0).max(5500),
  /** Extra one-way days when arriving by public transport (permits, long transfers, acclimatisation). */
  remote: z.number().min(0).max(3).default(0),
  airport: Hub.optional(),
  railhead: Hub.optional(),
  about: z.string().min(20),
  note: z.string().optional(),
  permits: z.string().optional(),
  places: z.array(Place).min(3),
  /** Wikipedia / Wikivoyage page this entry is based on. */
  source: Url,
  photo: Photo.optional(),
  /** false = drafted, not yet checked by a human. */
  verified: z.boolean().default(false),
  /** Date (YYYY-MM-DD) the facts were last cross-checked against the cited public sources; set together with verified: true. */
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /**
   * Translations of the curated text. `placeDesc[i]` translates `places[i].desc` (place names stay as-is).
   * Missing fields fall back to English.
   */
  tr: z
    .object({
      hi: z.object({ about: z.string().optional(), note: z.string().optional(), placeDesc: z.array(z.string()).optional() }).optional(),
      ta: z.object({ about: z.string().optional(), note: z.string().optional(), placeDesc: z.array(z.string()).optional() }).optional(),
    })
    .optional(),
});
export type Destination = z.infer<typeof Destination>;
export type DestinationInput = z.input<typeof Destination>;

/* ------------------------------ city ------------------------------ */

export const City = z.object({
  id: Slug,
  name: z.string(),
  state: StateCode,
  lat: Lat,
  lng: Lng,
  /** Nearest commercial airport IATA code. */
  airport: z.string().length(3),
  /** One of the 8 launch metros (gets curated nearby getaways and SEO pages). */
  metro: z.boolean().default(false),
  aliases: z.array(z.string()).default([]),
});
export type City = z.infer<typeof City>;

/* ----------------------------- holiday ---------------------------- */

export const Holiday = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string(),
  /** gazetted = central list; restricted = optional central; state = state government holiday. */
  kind: z.enum(["gazetted", "restricted", "state"]),
  /** "IN" for central holidays, otherwise a state code. */
  scope: z.union([z.literal("IN"), StateCode]),
});
export type Holiday = z.infer<typeof Holiday>;

export const HolidayFile = z.object({
  year: z.number().int(),
  sources: z.array(z.object({ name: z.string(), url: Url })),
  note: z.string().optional(),
  holidays: z.array(Holiday),
});
export type HolidayFile = z.infer<typeof HolidayFile>;

/* ------------------------- generated bundle ------------------------ */

/** Shape of data/generated/*.json consumed by engine + web. */
/* ----------------------------- festival ---------------------------- */

export const Festival = z.object({
  id: Slug,
  name: z.string(),
  /** First and last day (YYYY-MM-DD); same date for one-day events. */
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Destination ids where it is best experienced (must exist). */
  destinations: z.array(Slug).min(1),
  state: StateCode.optional(),
  desc: z.string(),
  /** true when the date is announced/fixed; false = estimated from the lunar calendar or last year. */
  confirmed: z.boolean().default(false),
  source: Url,
  tr: z.object({ hi: z.object({ name: z.string().optional(), desc: z.string().optional() }).optional(), ta: z.object({ name: z.string().optional(), desc: z.string().optional() }).optional() }).optional(),
});
export type Festival = z.infer<typeof Festival>;
export const FestivalFile = z.object({ year: z.number().int(), festivals: z.array(Festival) });

/**
 * Precomputed road distances (OSM routing at build time): roads[cityId][destinationId] = [km, hours].
 * Engine falls back to the straight-line estimate when a pair is missing.
 */
export type RoadTable = Record<string, Record<string, [number, number]>>;

export interface DataBundle {
  version: string;
  destinations: Destination[];
  cities: City[];
  holidays: Holiday[];
  festivals?: Festival[];
  roads?: RoadTable;
}

/* -------------------- engine contract (types only) ------------------ */

export type TravelMode = "road" | "train" | "flight";
export type WeeklyOff = "sat-sun" | "sun" | "2nd-4th-sat";

export interface Query {
  originId: string;
  /** Optional GPS position; overrides the city's coordinates for distance. */
  originPoint?: { lat: number; lng: number };
  /** Total days including travel. */
  days: number;
  /** Travel month (1–12). */
  month: Month;
  group: Group;
  kids: boolean;
  seniors: boolean;
  landscapes: Landscape[];
  interests: Interest[];
  /** Allowed travel modes. Default: all. */
  modes: TravelMode[];
  /** Travel overnight (night train/bus) so the trip loses less daytime. */
  overnightOK: boolean;
  /** Max budget tier, undefined = any. */
  budget?: 1 | 2 | 3;
  /** Is the trip window a long weekend (raises crowd expectations near metros). */
  longWeekend?: boolean;
  hiddenGems?: boolean;
  pace?: "relaxed" | "packed";
  /** Only places within this straight-line distance (km) of the start point; undefined = any distance. */
  maxKm?: number;
}

/** i18n-friendly message: the web app translates `code` with `params`. */
export interface Msg {
  code: string;
  params?: Record<string, string | number>;
}

export interface TravelEstimate {
  mode: TravelMode;
  /** One-way door-to-door hours (approx). */
  hours: number;
  /** One-way road distance in km (approx). */
  km: number;
  /** True if this leg can be done overnight. */
  overnight: boolean;
  /** Daytime days lost per direction (0, 0.5, 1, ...). */
  dayCost: number;
}

export interface Result {
  id: string;
  /** 0–100 */
  score: number;
  travel: TravelEstimate;
  /** All mode options considered, best first. */
  options: TravelEstimate[];
  reasons: Msg[];
  warnings: Msg[];
  /** Days available at the destination after travel. */
  daysThere: number;
  /** If set, the destination failed a hard filter (shown greyed in "Why not X?"). */
  excluded?: Msg;
}

export interface ItineraryDay {
  day: number;
  title: Msg;
  items: { kind: "travel" | "place" | "leisure"; text: string; placeType?: PlaceType }[];
}

export interface LongWeekend {
  start: string; // YYYY-MM-DD
  end: string;
  days: number;
  leavesNeeded: number;
  leaveDates: string[];
  holidays: { date: string; name: string }[];
}
