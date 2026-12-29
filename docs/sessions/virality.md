# Worker brief – VIRALITY + WEATHER: rich link previews and live weather

Read `docs/sessions/README.md` first.

## Goal
1. Shared links (WhatsApp/Telegram/X) should show the destination's own photo and a compelling title,
   not one generic image. 2. Destination pages show live weather for the next days.

## You own
- `<head>`/meta parts of `apps/web/src/pages/[...lang]/d/[id].astro`, `long-weekends.astro`,
  `festivals` (if present), results/vote pages: per-page `og:title`, `og:description`, `og:image`
  (Base.astro already accepts an `image` prop; lead owns Base.astro – ask if you need more props).
  Destination og:image = Wikimedia 1200 px thumbnail of its photo (free, no files added) with
  `og:image:width/height/alt`; title like "Coorg – best time, how to reach, 3-day plan · Trippick".
  Keep other edits on the destination page minimal (CONTENT and FESTIVALS workers also edit it).
- Weather: `workers/api/src/weather.ts` (new route `GET /api/weather?lat=&lng=` mounted in
  `workers/api/src/index.ts` with one line – the AUTH worker also edits index.ts, keep the change tiny),
  proxying **MET Norway Locationforecast 2.0 compact** (free, CC BY 4.0; required `User-Agent` with contact
  URL `https://github.com/Moulidharan7/trip-planner`; coordinates rounded to 2–3 decimals; respect
  `Expires`/`If-Modified-Since`; cache with the Workers Cache API ≥30 min). Return a small daily summary
  (next 5 days: min/max °C, rain mm, symbol). Tests with a mocked upstream.
- `apps/web/src/islands/destination/Weather.tsx` (hydrate `client:visible`; hides itself when the API is
  down/offline – the static page must not break) + `apps/web/src/i18n/locales/{en,hi,ta}/weather.json`.
  Credit "Weather: MET Norway (CC BY 4.0)" under the widget.
- Structured data: extend the destination JSON-LD if useful (image, geo).

## Check
Use a link-preview checker approach locally (curl the built HTML for og tags), screenshots of the weather
widget at 360 px, unit tests for the proxy.
