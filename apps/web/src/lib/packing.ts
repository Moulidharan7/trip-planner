/**
 * Rule-based packing checklist for a trip. Pure (no DOM, no I/O) so it is easy to test.
 * Inputs: the destination (landscape, interests, altitude, closures, highlights, permits, state), the month,
 * trip days, group, kids, seniors and – optionally – the main travel leg.
 * Item labels are i18n keys `packing.item.<id>`; reasons are `packing.why.<why>` (see locales/en/packing.json).
 */
import type { Destination, Group, Month, StateCode, TravelEstimate } from "@kc/schema";

export const PACK_CATS = ["docs", "clothes", "health", "gear", "kids", "seniors"] as const;
export type PackCat = (typeof PACK_CATS)[number];

export interface PackItem {
  /** Stable id – used for the i18n key and for the saved checkmarks. */
  id: string;
  cat: PackCat;
  /** Short reason code (`packing.why.<why>`), shown under the item. */
  why?: string;
  params?: Record<string, number>;
}

export type PackDest = Pick<
  Destination,
  "id" | "state" | "lng" | "cat" | "interests" | "stayAltitudeM" | "closures" | "highlights" | "remote"
> & { permits?: string };

export interface PackInput {
  dest: PackDest;
  month: Month | number;
  /** Total trip days (including travel). */
  days: number;
  group: Group;
  kids: boolean;
  seniors: boolean;
  /** Main travel leg (overnight or long journeys add comfort items). */
  travel?: Pick<TravelEstimate, "mode" | "hours" | "overnight">;
}

/** States with a cold North-Indian winter (Dec–Feb), incl. the Northeast. */
const NORTH: readonly StateCode[] = [
  "JK", "LA", "HP", "UK", "PB", "HR", "CH", "DL", "UP", "RJ", "BR", "JH", "MP",
  "SK", "AR", "AS", "ML", "NL", "MN", "MZ", "TR",
];
const NORTHEAST: readonly StateCode[] = ["SK", "AR", "AS", "ML", "NL", "MN", "MZ", "TR"];
/** Western Ghats states – leeches on forest trails in the rains (only the western side of TN). */
const GHATS: readonly StateCode[] = ["KA", "KL", "GA", "MH", "TN"];
const WINTER = [12, 1, 2];
const SW_MONSOON = [6, 7, 8, 9];

const inMonth = (months: number[], m: number) => months.includes(m);
const mentions = (text: string, re: RegExp) => re.test(text.toLowerCase());

/** Is it rainy at the destination in this month? (SW monsoon, NE monsoon on the Tamil coast, curated notes). */
export function isRainy(dest: PackDest, month: number): boolean {
  const curated =
    dest.closures.some((c) => inMonth(c.months, month) && mentions(c.reason, /monsoon|rain/)) ||
    dest.highlights.some((h) => inMonth(h.months, month) && h.tag === "monsoon");
  if (curated) return true;
  if (dest.state === "LA") return false; // rain shadow
  if (dest.cat.length === 1 && dest.cat[0] === "desert") return false;
  if (inMonth(SW_MONSOON, month)) return true;
  if ((dest.state === "TN" || dest.state === "PY") && month >= 10 && month <= 12) return true; // NE monsoon
  return NORTHEAST.includes(dest.state) && month === 5; // early rains in the Northeast
}

/** Is snow likely (curated snow highlight or snow closure that month)? */
export function isSnowy(dest: PackDest, month: number): boolean {
  return (
    dest.highlights.some((h) => inMonth(h.months, month) && (h.tag === "snow" || h.tag === "skiing")) ||
    dest.closures.some((c) => inMonth(c.months, month) && mentions(c.reason, /snow/))
  );
}

/** Build the checklist. Items are unique by id and ordered by category. */
export function packingList(input: PackInput): PackItem[] {
  const { dest, month, days, kids, seniors, travel } = input;
  const items = new Map<string, PackItem>();
  const add = (id: string, cat: PackCat, why?: string, params?: Record<string, number>) => {
    if (!items.has(id)) items.set(id, { id, cat, ...(why && { why }), ...(params && { params }) });
  };
  const has = (land: Destination["cat"][number]) => dest.cat.includes(land);
  const likes = (i: Destination["interests"][number]) => dest.interests.includes(i);
  const alt = dest.stayAltitudeM;
  const rainy = isRainy(dest, month);
  const snowy = isSnowy(dest, month);
  const northWinter = NORTH.includes(dest.state) && inMonth(WINTER, month);
  const veryCold = alt >= 2500 || snowy;
  const cold = veryCold || alt >= 1800 || northWinter;
  const cool = !cold && (alt >= 1000 || (has("hills") && (inMonth(WINTER, month) || month === 11)));
  const hot = !cold && !rainy && (has("desert") || has("plains") || has("beach")) && month >= 3 && month <= 6;
  const sunny = has("beach") || likes("beach") || has("desert") || alt >= 2500 || hot;

  // Documents & money – always
  add("id", "docs");
  add("tickets", "docs");
  add("cash", "docs", dest.remote >= 1 ? "remote" : undefined);
  if (dest.permits) add("permits", "docs", "permits");
  if (dest.remote >= 1 || dest.permits) add("offlineMaps", "docs", "remote");

  // Clothes
  add("clothes", "clothes", undefined, { n: Math.max(1, Math.min(days, 7)) });
  if (cold) {
    add("jacket", "clothes", alt >= 1800 ? "altitude" : "winter");
    add("layers", "clothes", alt >= 1800 ? "altitude" : "winter");
  }
  if (veryCold) {
    add("thermals", "clothes", snowy ? "snow" : "altitude");
    add("gloves", "clothes", snowy ? "snow" : "altitude");
  }
  if (cool) add("sweater", "clothes", "evenings");
  if (has("desert") && (inMonth(WINTER, month) || month === 11)) add("sweater", "clothes", "desertNights");
  if (rainy) {
    add("rainJacket", "clothes", "rain");
    add("quickDry", "clothes", "rain");
    add("sandals", "clothes", "rain");
  }
  if (has("beach") || likes("beach")) {
    add("swimwear", "clothes", "beach");
    add("flipFlops", "clothes", "beach");
  }
  if (hot) add("cotton", "clothes", "heat");
  if (likes("pilgrimage")) add("modest", "clothes", "temples");
  if (likes("wildlife")) add("earthy", "clothes", "safari");
  if (likes("trekking") || likes("adventure")) add("trekShoes", "clothes", "trails");
  else add("walkingShoes", "clothes");

  // Health
  add("meds", "health");
  if (sunny) {
    add("sunscreen", "health", alt >= 2500 ? "altitudeSun" : "sun");
    add("hat", "health", alt >= 2500 ? "altitudeSun" : "sun");
  }
  if (veryCold) add("lipBalm", "health", "dry");
  if (alt >= 2500) add("altitudeMeds", "health", "altitude");
  if (has("hills")) add("motion", "health", "ghats");
  if (has("forest") || has("backwaters") || likes("wildlife") || rainy) add("repellent", "health", "mosquitoes");
  if (rainy && GHATS.includes(dest.state) && dest.lng < 78.5 && (has("hills") || has("forest")) && alt < 2500)
    add("leechSocks", "health", "leeches");
  if (hot || has("desert")) add("ors", "health", "heat");

  // Gear
  add("charger", "gear");
  add("bottle", "gear");
  if (rainy) add("dryBag", "gear", "rain");
  if (rainy || has("beach")) add("umbrella", "gear", rainy ? "rain" : "sun");
  if (likes("trekking") || likes("adventure") || dest.remote >= 1) add("torch", "gear", "trails");
  if (likes("trekking") || likes("adventure")) add("daypack", "gear", "trails");
  if (likes("wildlife")) add("binoculars", "gear", "safari");
  if (has("desert")) add("scarf", "gear", "dust");
  if (travel && (travel.overnight || travel.hours >= 6)) add("travelPillow", "gear", travel.overnight ? "overnight" : "longTrip");
  if (days >= 5) add("laundry", "gear", "longStay");

  // Kids
  if (kids) {
    add("kidsMeds", "kids");
    add("snacks", "kids");
    add("wipes", "kids");
    add("kidsFun", "kids", travel && travel.hours >= 4 ? "longTrip" : undefined);
    if (cold) add("kidsWarm", "kids", alt >= 1800 ? "altitude" : "winter");
  }

  // Seniors
  if (seniors) {
    add("regularMeds", "seniors");
    add("prescriptions", "seniors");
    add("gripShoes", "seniors", has("hills") || rainy ? "slippery" : undefined);
    add("cushion", "seniors", travel && travel.hours >= 4 ? "longTrip" : undefined);
  }

  const order = (c: PackCat) => PACK_CATS.indexOf(c);
  return [...items.values()].sort((a, b) => order(a.cat) - order(b.cat));
}

/** localStorage key for the checked items of one trip (same place + month = same trip). */
export const packKey = (destId: string, month: number) => `kc.pack.${destId}.${month}`;

/** Checked item ids from storage (empty on any error / bad data). */
export function loadChecked(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}

export function saveChecked(key: string, ids: string[]): void {
  try {
    if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
    else localStorage.removeItem(key);
  } catch {
    /* private mode – keep working in memory */
  }
}

/** WhatsApp text: bold title, items grouped by category, ✅ for packed and ⬜ for still to pack. */
export function packingText(
  title: string,
  items: PackItem[],
  checked: ReadonlySet<string>,
  label: (item: PackItem) => string,
  catLabel: (cat: PackCat) => string,
): string {
  const lines = [`*${title.replace(/\*/g, "")}*`];
  for (const cat of PACK_CATS) {
    const list = items.filter((i) => i.cat === cat);
    if (!list.length) continue;
    lines.push("", `*${catLabel(cat)}*`, ...list.map((i) => `${checked.has(i.id) ? "✅" : "⬜"} ${label(i)}`));
  }
  return lines.join("\n");
}
