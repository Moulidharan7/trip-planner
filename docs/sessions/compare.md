# Worker brief – COMPARE + PACKING: help groups decide, and get ready

Read `docs/sessions/README.md` first. English only for new strings (hi/ta fall back to en).

## You own
- `apps/web/src/islands/results/Results.tsx` (compare selection + the share-link fix below),
  `apps/web/src/islands/destination/TripPlan.tsx` (packing list section),
  new `apps/web/src/pages/[...lang]/compare.astro`, `apps/web/src/islands/compare/**`,
  new `apps/web/src/lib/packing.ts` (+ tests), `apps/web/src/i18n/locales/en/{compare,packing}.json`,
  `apps/web/src/i18n/locales/en/results.json` (new keys only)

## Tasks
1. **Compare 2–3 places.** On result cards add a small "Compare" toggle (max 3, sticky bottom bar "Compare (2)"
   → `/compare?ids=coorg,ooty&<same query params>`). The compare page (island, loads bundle at runtime, runs the
   engine for the query) shows a side-by-side table that works at 360 px (horizontal scroll inside the table,
   sticky first column): photo, match %, travel time & mode from your origin, days needed, best months strip,
   crowd (peak) in your month, budget, altitude, group fit, top reasons/warnings, festivals in your month,
   "Plan this" + "Add all to group vote" (reuse AddToVote / vote helpers). Without a query: ask for city.
   Link previews: reuse OgMeta pattern.
2. **Packing checklist** on the trip plan (TripPlan): rule-based in `lib/packing.ts` from destination
   (landscape, interests, altitude, closures/monsoon months, permits), month, days, group, kids, seniors:
   e.g. warm layers above 1,800 m or in Dec–Feb north, rain gear in monsoon months, sunscreen/hat for beach,
   leech socks for Western Ghats monsoon, ID + permit copies, motion-sickness meds for ghats, kids/seniors
   items. Checkable items saved in localStorage per trip; "Share list" via WhatsApp text. Tests for rules.
3. **Share-link fix (Results):** when the origin came from `kc.place` storage (not the URL), the share link
   must include `at/n/me` params (use `writeQuery(q, now, place)`), so friends see the same start point.

## Check
Screenshots at 360 px of results with compare bar, the compare page, and the packing list. Tests pass.
