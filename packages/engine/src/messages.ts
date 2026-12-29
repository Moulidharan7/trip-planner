/**
 * English templates for every Msg code the engine emits ({param} placeholders).
 * The web app copies these keys into its i18n locales (en/hi/ta) and translates with t(lang, code, params).
 *
 * Param conventions:
 * - `month` is the English short month name ("Jan"); `monthNum` (1–12) is passed alongside so other
 *   languages can substitute their own month name.
 * - `text` / `reason` are curated English strings from the data files.
 * - Itinerary items of kind "travel" / "leisure" carry a message code in `text` (place items carry the
 *   place name), so `t(lang, item.text)` works for every item.
 */
export const ENGINE_MESSAGES_EN: Record<string, string> = {
  // reasons
  "reason.season.best": "Great time to visit in {month}",
  "reason.highlight": "{text}",
  "reason.festival": "{name} happens in {month}",
  "reason.group.family": "Great for families",
  "reason.group.friends": "Great for friends",
  "reason.group.couple": "Great for couples",
  "reason.group.solo": "Great for solo travellers",
  "reason.kids": "Kid-friendly",
  "reason.seniors": "Comfortable for seniors",
  "reason.travel.road": "~{hours} h by road",
  "reason.travel.train": "~{hours} h by train",
  "reason.travel.flight": "~{hours} h door to door by flight",
  "reason.travel.overnight.road": "Overnight bus or drive (~{hours} h) – saves daytime",
  "reason.travel.overnight.train": "Overnight train (~{hours} h) – arrive in the morning",
  "reason.interest.snow": "Snow",
  "reason.interest.waterfalls": "Waterfalls",
  "reason.interest.pilgrimage": "Temples and pilgrimage",
  "reason.interest.wildlife": "Wildlife",
  "reason.interest.heritage": "Heritage and history",
  "reason.interest.adventure": "Adventure activities",
  "reason.interest.beach": "Beaches",
  "reason.interest.food": "Good local food",
  "reason.interest.relax": "Relaxing, slow pace",
  "reason.interest.trekking": "Treks and hikes",
  "reason.interest.nightlife": "Nightlife",
  "reason.daysFit": "Your days fit well (ideal {ideal} days)",
  "reason.quiet": "Usually not crowded in {month}",
  "reason.hiddenGem": "Less-known gem",
  "reason.multiLandscape": "Mix of landscapes in one trip",

  // warnings
  "warn.altitude": "High altitude ({m} m) – not ideal for kids or seniors",
  "warn.altitudeAcclimatise": "Very high altitude ({m} m) – plan a rest day to acclimatise",
  "warn.closure.soft": "Partly closed in {month}: {reason}",
  "warn.permit": "Permit needed: {text}",
  "warn.remote": "Allow ~{days} extra day(s) each way for transfers",
  "warn.season.shoulder": "Just outside the best season",
  "warn.offSeason": "Not the best season in {month}",
  "warn.peak": "Peak season in {month} – expect crowds, book early",
  "warn.longWeekendCrowd": "Long-weekend rush expected from nearby cities",
  "warn.longTravel": "Long journey: ~{hours} h each way",
  "warn.tight": "Tight: ~{have} days there, ideal is {ideal}",
  "warn.tooLong": "Needs only ~{ideal} days – combine with a nearby place",
  "warn.group.family": "Not ideal for families",
  "warn.group.friends": "Not ideal for friend groups",
  "warn.group.couple": "Not ideal for couples",
  "warn.group.solo": "Not ideal for solo travellers",
  "warn.kids": "Not very kid-friendly",
  "warn.seniors": "Not very comfortable for seniors",
  "warn.interestSeason.snow": "Snow unlikely in {month}",
  "warn.interestSeason.waterfalls": "Waterfalls are thin in {month}",
  "warn.interestSeason.wildlife": "Not the wildlife season in {month}",
  "warn.interestSeason.beach": "Not beach season in {month}",

  // hard filters ("Why not X?")
  "excl.landscape": "Doesn't match the landscapes you picked",
  "excl.days": "Needs {min} days, you'd have {have}",
  "excl.closed": "Closed in {month}: {reason}",
  "excl.altitude": "Too high ({m} m) for kids or seniors",
  "excl.budget": "Above your budget",
  "excl.noMode": "Can't be reached with the travel modes you picked",
  "excl.tooFar": "{km} km away – outside your {max} km range",

  // itinerary titles
  "itin.title.dayTrip": "Day {n} · Day trip",
  "itin.title.transit": "Day {n} · On the way",
  "itin.title.arrival": "Day {n} · Arrive and settle in",
  "itin.title.explore": "Day {n} · Explore",
  "itin.title.leisure": "Day {n} · Easy day",
  "itin.title.departure": "Day {n} · Head home",

  // itinerary items (kind travel / leisure)
  "itin.travel.there.road": "Drive or take a bus there",
  "itin.travel.there.train": "Train there, then a cab to town",
  "itin.travel.there.flight": "Fly there, then a cab to town",
  "itin.travel.arriveOvernight.road": "Arrive in the morning after an overnight bus or drive",
  "itin.travel.arriveOvernight.train": "Arrive in the morning after an overnight train",
  "itin.travel.back.road": "Drive or take a bus home",
  "itin.travel.back.train": "Cab to the station, train home",
  "itin.travel.back.flight": "Cab to the airport, fly home",
  "itin.travel.leaveOvernight.road": "Evening: overnight bus or drive home",
  "itin.travel.leaveOvernight.train": "Evening: overnight train home",
  "itin.travel.onTheWay": "Travel day",
  "itin.travel.checkin": "Check in and rest",
  "itin.leisure.market": "Local market and food",
  "itin.leisure.cafe": "Rest / café time",
  "itin.leisure.daytrip": "Day trip nearby",
  "itin.leisure.evening": "Evening stroll around town",
};

export const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Render a Msg with a template dictionary (defaults to English). Unknown codes render as the code. */
export function formatMsg(
  msg: { code: string; params?: Record<string, string | number> },
  dict: Record<string, string> = ENGINE_MESSAGES_EN,
): string {
  const s = dict[msg.code] ?? msg.code;
  const p = msg.params;
  if (!p) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (p[k] !== undefined ? String(p[k]) : m));
}
