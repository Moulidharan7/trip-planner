# Worker brief – ROADS: real road times instead of straight-line guesses

Read `docs/sessions/README.md` first.

## Goal
Travel times use straight-line km × a road factor, which is 30–50 % off on ghat/coastal routes. Precompute real
road distance + duration **at build time** for every curated city × destination pair from OpenStreetMap
routing, commit the table, and make the engine use it.

## Already done (lead)
`packages/schema`: `RoadTable = Record<cityId, Record<destinationId, [km, hours]>>`, `DataBundle.roads?`;
`build.ts` loads optional `data/curated/roads.json` (validated) into the bundle.

## You own
- `packages/schema/src/build-roads.ts` (new script, add `"roads"` to packages/schema/package.json scripts)
- `data/curated/roads.json` (generated, committed)
- `packages/engine/src/travel.ts` (+ engine tests). Touch `rank.ts` only if strictly needed (a parallel
  FESTIVALS worker adds a reason there).

## Requirements
1. Script: use the public OSRM demo **table** service (`https://router.project-osrm.org/table/v1/driving/...`
   with `sources`/`destinations` and `annotations=distance,duration`) – build time only, never from the
   browser. Be polite: chunk requests (≤ ~100 coordinates each), ≥1 s between requests, UA header
   `Trippick/0.1 (https://github.com/Moulidharan7/trip-planner)`, retry with backoff, cache raw responses in
   `data/raw/roads/` (gitignored). **Incremental:** only compute pairs missing from roads.json (new
   destinations get added by another worker later; the lead re-runs the script after merging).
   Skip pairs with no road route (islands) or absurd results; round km to integers and hours to 0.1.
   Use the destination's town centre (`lat/lng`). OSRM durations are free-flow car times – apply a realistic
   India factor (justify it, e.g. ×1.25–1.4, maybe higher on hills; compare a few known routes like
   Bengaluru→Coorg ≈ 5–6 h, Chennai→Pondicherry ≈ 3–3.5 h, Mumbai→Lonavala ≈ 2–2.5 h, Delhi→Manali ≈ 12–14 h).
2. Engine: road option uses `roads[city][dest]` when the origin is a curated city. For a GPS/town origin
   (`originPoint`), scale the nearest city's entry by straight-line ratio (or a better cheap method), and fall
   back to today's estimate when a pair is missing. Train/flight estimates may use road km where it helps
   (e.g. train km ≈ road km). Keep `estimateTravel`/`rank` signatures stable.
3. Golden tests in `test/golden.test.ts` must still pass; update expectations only when the new data is more
   correct, and say which ones and why. Add tests for table lookup, origin-point scaling and fallback.
4. Attribution: routes © OpenStreetMap contributors, OSRM – tell the lead the exact line for /attribution.

## Check
Show before/after travel hours for ~15 well-known routes across the 8 metros in your report.
