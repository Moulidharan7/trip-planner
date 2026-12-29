# Worker brief – LOCATIONS: start from any town, or your exact location

Read `docs/sessions/README.md` first (common rules, definition of done, report format).

## Goal
Today the city picker only lists 40 curated cities, and "Use my location" snaps to the nearest of them.
Users want (a) **every Indian town / city suburb** in the picker and (b) **"Use my location" to use their
exact spot** and show it on the page ("📍 Near Whitefield, Bengaluru").

## What is already done (by the lead)
- `data/curated/places.json` (committed, 17.7k rows) → `pnpm data` validates it and writes
  `data/generated/places.json` → `apps/web/scripts/copy-data.mjs` copies it to `/data/places.json`.
  Row format: `[name, stateCode, lat, lng, kind, near]` – kind `"t"` = city/town, `"s"` = suburb;
  `near` = parent town for suburbs (e.g. `["Whitefield","KA",12.97,77.75,"s","Bengaluru"]`).
  ~790 KB raw / ~240 KB gzip. Excluded from the SW precache; runtime-cached (StaleWhileRevalidate).
- The engine already supports a GPS start: `Query.originPoint?: {lat,lng}`. `resolveOrigin()` in
  `packages/engine/src/rank.ts` uses `originPoint` for distances and takes the airport from `originId`'s city.
  So: **always keep `originId` = nearest curated city** (fallback + airport), and add `originPoint`.

## You own
- `apps/web/src/components/ui/CityPicker.tsx`
- `apps/web/src/lib/query.ts`, new `apps/web/src/lib/places.ts`, `apps/web/src/lib/format.ts` (only if needed)
- `apps/web/src/islands/finder/Finder.tsx`, `apps/web/src/islands/results/Results.tsx`,
  `apps/web/src/islands/destination/TripPlan.tsx`, `apps/web/src/islands/destination/SaveButton.tsx`
- `apps/web/src/pages/attribution.astro` (add GeoNames CC BY 4.0 credit + OSM place names)
- location-related keys in `apps/web/src/i18n/locales/{en,hi,ta}/{finder,results,destination}.json`
- `apps/web/test/*` (add tests)

A parallel DESIGN worker is restyling the app (colours, fonts, shared classes). **Change logic, not looks:**
keep existing class names/markup structure where you can; new UI should reuse the existing classes/patterns.

## Requirements
1. **`lib/places.ts`** (client-safe, no static JSON import): `loadPlaces()` (fetch `/data/places.json` once,
   cached promise, retry after failure), `searchPlaces(query, places, limit)` (diacritic/case-insensitive;
   prefix matches before substring; towns before suburbs; respects list order = importance),
   `nearestPlace(point, places)` (prefer a suburb/town within ~15 km), `nearestCity(point, cities)`.
2. **CityPicker**
   - Curated cities still listed first (metros first, aliases like "bangalore" keep working).
   - When the user types ≥2 chars, lazily load places and show matching towns/suburbs under the cities
     (cap the list, e.g. 30). Show disambiguation: `Anna Nagar · Chennai, TN`, `Hosur · TN`.
   - Picking a town → `originId` = nearest curated city, `originPoint` = the town's lat/lng, label = town name.
   - **Use my location** → `originPoint` = GPS position **rounded to 2 decimals (~1 km)** – never store or put
     exact coordinates in URLs/localStorage (shared links must not reveal a home address).
     Label = nearest place from places.json, shown as "📍 Near Whitefield, Bengaluru" (translated).
     Handle denied permission / timeout / no geolocation with a clear message.
   - Do **not** load places.json on page load – only on typing or on "Use my location".
3. **URL params** (`lib/query.ts`): keep `c=<curated city id>` always; add `at=<lat>,<lng>` (2–3 decimals)
   and `n=<label>` (place name), plus `me=1` when it came from GPS. `readQuery` validates them (India bbox,
   short label, strip markup) and returns the place info; `writeQuery` writes them. Old links without these
   params must work exactly as before. Add unit tests.
4. **Remember** the last origin: keep `kc.city` (id) for compatibility and add `kc.place` (JSON: label, lat,
   lng, me) so Finder/Results/TripPlan restore a town or GPS origin.
5. **Show the origin everywhere it is named today**: results summary/heading ("from Whitefield"), share text,
   WeekendMap origin star (use the point, not the city centre), TripPlan heading + its own picker, SaveButton
   summary. Travel times then come from the exact point via the engine.
6. Group vote keeps using `originId` only (no change needed there).
7. Attribution page: credit GeoNames (CC BY 4.0, https://www.geonames.org) and OpenStreetMap place names.

## Check
- Home page first-load JS stays within budget; places.json is not requested until you type/locate
  (verify in the production preview network log).
- Manual: type "whitef" → Whitefield (Bengaluru) → results show "from Whitefield" and travel times differ
  slightly from Bengaluru centre; type "hosur", "kalpetta", "mohali"; GPS flow with a mocked position
  (e.g. Playwright `geolocation` + `permissions`) shows "Near …"; deny permission → message.
- 360 px: picker list readable, no horizontal scroll.
