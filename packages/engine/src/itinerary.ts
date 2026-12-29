/**
 * Day-by-day plan, base-town model: arrival day (light) → full days (3 relaxed / 4 packed places, curated order
 * with type variety) → departure day (light). Long journeys add pure travel days. Runs out of places → leisure.
 *
 * Item `text`: place name for kind "place"; a message code (see ENGINE_MESSAGES_EN) for "travel" / "leisure".
 */
import type { Destination, ItineraryDay, Place, Result } from "@kc/schema";

type Item = ItineraryDay["items"][number];

const LEISURE = ["itin.leisure.daytrip", "itin.leisure.market", "itin.leisure.cafe"] as const;
/** How far ahead in the curated list we look to avoid two places of the same type on one day. */
const VARIETY_LOOKAHEAD = 3;

/** Places on a light (arrival / departure) day, from the share of that day spent travelling. */
function lightDayPlaces(travelShare: number): number {
  if (travelShare >= 1) return 0;
  return travelShare >= 0.5 ? 1 : 2;
}

export function planItinerary(
  dest: Destination,
  result: Pick<Result, "travel" | "daysThere">,
  totalDays: number,
  pace: "relaxed" | "packed" = "relaxed",
): ItineraryDay[] {
  const n = Math.max(1, Math.floor(totalDays));
  const { mode, overnight, dayCost } = result.travel;
  const perDay = pace === "packed" ? 4 : 3;
  const queue: Place[] = [...dest.places];
  let leisureIdx = 0;

  const takePlaces = (k: number): Item[] => {
    const picked: Place[] = [];
    while (picked.length < k && queue.length) {
      const used = new Set(picked.map((p) => p.type));
      let idx = queue.slice(0, VARIETY_LOOKAHEAD).findIndex((p) => !used.has(p.type));
      if (idx < 0) idx = 0;
      picked.push(queue.splice(idx, 1)[0]!);
    }
    return picked.map((p) => ({ kind: "place", text: p.name, placeType: p.type }));
  };
  const leisure = (items: Item[], upTo: number) => {
    for (let guard = 0; items.length < upTo && guard < LEISURE.length * 2; guard++) {
      const code = LEISURE[leisureIdx++ % LEISURE.length]!;
      if (!items.some((i) => i.text === code)) items.push({ kind: "leisure", text: code });
    }
  };
  const travel = (code: string): Item => ({ kind: "travel", text: code });

  const days: ItineraryDay[] = [];
  const push = (code: string, items: Item[]) => days.push({ day: days.length + 1, title: { code, params: { n: days.length + 1 } }, items });

  if (n === 1) {
    push("itin.title.dayTrip", [
      travel(`itin.travel.there.${mode}`),
      ...takePlaces(result.travel.hours <= 3 ? 2 : 1),
      travel(`itin.travel.back.${mode}`),
    ]);
    return days;
  }

  // Pure travel days each way (dayCost 1.5 → 1 travel day, then arrive at midday), capped to fit the trip.
  const transitNeeded = dayCost > 1 ? Math.ceil(dayCost) - 1 : 0;
  const transit = Math.min(transitNeeded, Math.floor((n - 2) / 2));
  const share = Math.max(0, dayCost - transitNeeded);

  for (let i = 0; i < transit; i++) push("itin.title.transit", [travel("itin.travel.onTheWay")]);

  // arrival
  const arrival: Item[] = overnight
    ? [travel(`itin.travel.arriveOvernight.${mode}`)]
    : [travel(`itin.travel.there.${mode}`), travel("itin.travel.checkin")];
  const arrivalPlaces = takePlaces(lightDayPlaces(share));
  arrival.push(...arrivalPlaces);
  if (!arrivalPlaces.length) arrival.push({ kind: "leisure", text: "itin.leisure.evening" });
  push("itin.title.arrival", arrival);

  // full days
  for (let i = 0, full = n - 2 - 2 * transit; i < full; i++) {
    const items = takePlaces(perDay);
    const anyPlace = items.length > 0;
    leisure(items, Math.min(perDay, 2));
    push(anyPlace ? "itin.title.explore" : "itin.title.leisure", items);
  }

  // departure
  const departure = takePlaces(lightDayPlaces(share));
  departure.push(travel(overnight ? `itin.travel.leaveOvernight.${mode}` : `itin.travel.back.${mode}`));
  push("itin.title.departure", departure);

  for (let i = 0; i < transit; i++) push("itin.title.transit", [travel("itin.travel.onTheWay")]);
  return days;
}
