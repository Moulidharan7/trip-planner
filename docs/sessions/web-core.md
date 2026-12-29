# Worker: WEB CORE (`apps/web` – finder, results, destination pages)

**Owns:** `apps/web/src/pages/[...lang]/{index,results,saved}.astro`, `apps/web/src/pages/[...lang]/d/**`,
`apps/web/src/pages/{attribution,404}.astro`, `apps/web/src/islands/{finder,results,destination}/**`,
`apps/web/src/components/ui/**`, `apps/web/src/lib/{query,saved,format}.ts` (new files),
locales `finder.json`, `results.json`, `destination.json`, `engine.json` (hi/ta translations of the engine's
`ENGINE_MESSAGES_EN` codes – read codes from `packages/engine` once available; until then use the stub codes).
**Not yours:** map/, share/, vote/ components (use them via their contract props), long-weekends and vote pages,
`Base.astro`, `i18n/index.ts`, `lib/data.ts` (ask the lead for changes).

The engine is being implemented in parallel – code against the signatures in `packages/engine/src/index.ts`
(the stubs already return data so you can see results).

## Build
1. **Home** – one-line natural-language box (`parseQuery` fills the form) + **3-tap finder** island:
   city (searchable select of the 40 cities, remembered in localStorage `kc.city`, "Use my location" →
   nearest city by haversine) → when (chips: Day trip=1, Weekend=2, Long weekend=3, 4–5 days, A week=7,
   custom; month select, default current month) → who (Family / Friends / Couple / Solo + "with kids",
   "with seniors" toggles). Optional collapsible filters: landscapes, interests, budget tier, travel modes,
   overnight travel OK, hidden gems. Submit → `/results?...` (short params, e.g. `c=bengaluru&d=3&m=1&g=family&k=1&l=hills,beach&i=snow`).
   Put URL⇄Query helpers in `lib/query.ts` (shareable, robust to bad params).
2. **Results** (`results.astro` shell + island) – `loadBundle()` → `rank()`. List ⇄ map toggle (map =
   `WeekendMap` contract; band from best option: ≤4 h "4h", ≤8 h "8h", overnight "overnight", else "far").
   Card: photo thumb (Commons thumburl with width 320 – replace the `/NNNpx-` segment), name, state,
   match %, top 2 reasons + warnings (translated), travel line ("~5 h drive · overnight train possible"),
   days there, `AddToVote` contract button, link to `/d/<id>?<same query>`. "Why not X?" box (`explain`).
   Empty state with tips. Share results via `ShareBar` contract (WhatsApp text of the top 5).
3. **Destination page** `d/[id].astro` – static for every destination in every language: hero photo with
   credit (author, licence, link to Commons page), about, **12-month strip** (best / peak / highlight),
   highlights, closures, permits, note, places (type emoji), `DestinationMap` contract, getting there
   (airport + railhead). If the URL carries a query → island shows travel options from that city and the
   **day-by-day plan** (`buildItinerary`) + `ShareBar` with a WhatsApp-formatted plan; without a query →
   "Plan from your city" mini form. **Save offline** button (store in localStorage `kc.saved` and
   `fetch()` the page so the service worker caches it). Draft badge when `verified: false`, source link,
   "Report a problem" (`reportUrl` from `lib/data.ts`), JSON-LD `TouristDestination`.
4. **Saved** page – saved trips from localStorage, works offline.
5. **Attribution** page – sources, licences and the per-photo credits of every destination. **404** page.
6. hi/ta translations for every key you add.
Check: home first-load JS ≤150 KB gz (look at `dist/_astro` sizes), Lighthouse-friendly markup, 360 px.
