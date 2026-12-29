# Worker: ENGINE (`packages/engine`)

**Owns:** `packages/engine/**` except `src/longweekends.ts` and `test/longweekends.test.ts` (long-weekends worker).
Implement the bodies of every function in `src/index.ts` (keep exported signatures; you may add exports and
split code into `src/travel.ts`, `src/rank.ts`, `src/itinerary.ts`, `src/parse.ts`, `src/messages.ts`).
Pure TypeScript – no I/O, no DOM. Tests in `packages/engine/test/*.test.ts` (Vitest).

## Travel (`estimateTravel`) – approximate, labelled "approx." in the UI
- Road: km = haversine × detour factor (≈1.3 plains; ≈1.45 for hill/NE destinations). Hours from km at
  realistic Indian speeds (≈55 km/h highways) plus a hill penalty using `stayAltitudeM`
  (e.g. +1 h > 1,000 m, +2.5 h > 2,500 m). **Calibrate** so these anchors are within ±25% (assert in tests):
  Bengaluru→coorg ~5.5 h · Bengaluru→ooty ~7 h · Bengaluru→chikmagalur ~5 h · Mumbai→lonavala ~2 h ·
  Pune→mahabaleshwar ~3 h · Delhi→shimla ~7.5 h · Delhi→manali ~12 h · Delhi→nainital ~7 h ·
  Delhi→rishikesh ~5.5 h · Chennai→yercaud ~5.5 h · Kolkata→darjeeling ~13 h · Hyderabad→araku ~12 h.
- Train: only if `dest.railhead` and straight distance > 150 km. hours ≈ (straight km × 1.25)/50 + 1 h
  station overhead + `railhead.driveHours`. `overnight: true` when the train part is ~7–14 h.
- Flight: only if `dest.airport` and straight distance > 600 km and airports differ.
  hours = 2.5 + straight km/700 + `airport.driveHours`.
- Road overnight (bus) allowed for ~7–12 h legs.
- `dayCost` (daytime days lost one way): overnight → 0.25 (arrive tired in the morning), ≤3 h → 0.25,
  ≤6 h → 0.5, ≤11 h → 1, longer → hours/11 rounded up to 0.5. Add `dest.remote` for train/flight.
- Respect `query.modes` and `query.overnightOK`; `options` sorted best first (lowest dayCost, then hours).

## Ranking (`rank`, `explain`)
Hard filters → `excluded` Msg (shown in "Why not X?", omitted from `rank` unless `includeExcluded`):
landscapes (any match; empty = all) · `daysThere < days[0]` ("needs {min} days, you'd have {have}") ·
hard closure in month · kids/seniors and `stayAltitudeM > 3000` · budget above `query.budget` · no allowed mode.
Score 0–100 (original weights – current values live in the knob block at the top of `packages/engine/src/rank.ts`): group fit 20 (`fit[group]`, averaged with `fit.kids`/`fit.seniors` when toggled) ·
season 20 (best month 1.0, highlight month bonus, otherwise ~0.3, soft closure −) · travel efficiency 15
(1 − 2×dayCost/days) · days fit 10 · utilisation 10 (avoid 2-day places for 10-day trips) · crowd 10
(peak month lowers; `longWeekend` + within ~8 h of a metro lowers more; `hiddenGems` doubles this weight and
favours low-peak places) · interest match 10 · multi-landscape bonus 5.
Reasons/warnings are `Msg {code, params}`. Export `ENGINE_MESSAGES_EN: Record<string, string>` with an
English template for every code (e.g. `"reason.season.best": "Great time to visit in {month}"`,
`"warn.altitude": "High altitude ({m} m) – not ideal for kids or seniors"`, `"reason.highlight": "{text}"`).
The web worker translates these codes into hi/ta. `rank` over 500 destinations must take < 20 ms.

## Itinerary (`buildItinerary`)
Base-town model: day 1 = arrival (light: 1 place if dayCost ≥ 0.5, else 2), middle days = 3 places (relaxed)
or 4 (packed) following the curated `places` order with type variety, last day = departure (light). If places
run out → leisure items ("Local market & food", "Rest / café", "Day trip nearby"). Titles as Msg codes.

## Parser (`parseQuery`)
English + common Hinglish/Tanglish + a few Devanagari/Tamil words: numbers of days ("3 days", "3 din",
"weekend"=2, "long weekend"=3, "week"=7), group (family/parivar/kudumbam, friends/dost/nanbargal,
couple/honeymoon, solo/akela), kids (kids/bacche/kuzhandhai), seniors (parents/elderly/buzurg),
landscapes (hills/pahad/malai/पहाड़/மலை, beach/samundar/kadal/समुद्र/கடல், forest/jungle/kaadu, desert,
backwaters), interests (snow/barf, temple/mandir/kovil→pilgrimage, safari/wildlife, waterfall/jharna/aruvi,
trek, food), months (jan…dec, full names), city via `name`/`aliases` ("from X", "X se"). ≥15 tests.

## Golden tests (`test/golden.test.ts`)
Load `data/generated/bundle.json` (run `pnpm data` first) and assert robust expectations (other workers are
adding ~150 more destinations, so assert "top 8 contains ≥2 of {set}", not exact order), e.g.
Bengaluru · 3 days · family · Jan → ≥2 of {coorg, chikmagalur, ooty, wayanad, yercaud, kodaikanal, munnar};
Delhi · 4 days · friends · Dec · interest snow → ≥2 of {manali, shimla, auli, kashmir, dalhousie};
Delhi · 3 days · family + seniors · Jul → ladakh and spiti not in results;
Mumbai · 2 days · Jul → lonavala in top 3; Kolkata · 5 days · Oct → ≥1 of {darjeeling, gangtok}.
