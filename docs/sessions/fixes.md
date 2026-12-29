# Worker brief – FIXES: polish and hardening

Read `docs/sessions/README.md` first. English only for any new strings (hi/ta fall back to en).

## You own (and only these)
- `apps/web/src/components/ui/CityPicker.tsx` (performance only), `apps/web/src/components/map/**`,
  `apps/web/src/pages/dev/**`, `apps/web/src/islands/destination/SavedList.tsx`,
  new `apps/web/src/pages/[...lang]/terms.astro` + `apps/web/src/i18n/locales/en/terms.json`,
  `workers/api/src/index.ts` (poll creation only) + its tests, `apps/web/astro.config.mjs` (only if needed for dev page)

## Tasks
1. **Results map: flights get their own band.** In WeekendMap/weekendScene, destinations whose best option is a
   flight must not share the "4–8 h" colour with drives. Add a "flight" band (distinct, colour-blind-safe,
   legend entry "By flight"), keep existing band colours otherwise. The band is decided in
   `apps/web/src/lib/format.ts` `travelBand()` – you may edit that one function (+ its tests) and the
   `TravelBand` type in WeekendMap. Also fix `weekendScene.ts` canvas background to the current paper colour
   (`#f8f5ef`).
2. **Town search on cheap phones:** CityPicker searches 17.7k places on every keystroke – debounce (~120 ms)
   and/or precompute normalised names once after load; keep behaviour identical.
3. **`/dev/map` must not ship to production:** build it only in dev (e.g. move to a dynamic route whose
   `getStaticPaths` returns [] when `import.meta.env.PROD`), keep it working in `pnpm dev`.
4. **SavedList** listens to the `kc:saved` window event (fired by lib/saved.ts after sync) and re-renders.
5. **Polls:** when a signed-in session exists at poll creation, set `polls.user_id` (see `workers/api/src/auth/*`
   for the session helper). Tests.
6. **Terms of use page** (`/terms`, en): short and plain – information is approximate (travel times, dates,
   closures, permits); verify with official sources before travelling; no bookings; user content (polls,
   feedback) rules; no warranty; contact via the feedback form. Tell the lead to link it in the footer.

## Check
Unit tests for travelBand + poll user_id; screenshot of results map at 360 px showing the flight band.
