# Worker brief – FESTIVALS: 2027 festivals & events calendar

Read `docs/sessions/README.md` first.

## Goal
Festivals are a top reason Indians travel (Hornbill, Pushkar fair, Mysuru Dasara, Rann Utsav, Thrissur Pooram,
Hampi Utsav, Ziro, Konark dance festival, Goa carnival …). Add a 2027 calendar linked to destinations.

## Already done (lead)
Schema `Festival` / `FestivalFile` (`data/curated/festivals/<year>.yaml`, `{year, festivals: [...]}`) with
`id, name, start, end, destinations[], state?, desc, confirmed, source, tr{hi,ta}{name,desc}`;
`build.ts` loads the folder and checks destination ids; `DataBundle.festivals?`.

## You own
- `data/curated/festivals/2027.yaml` (~40 festivals/events at existing destination ids; only real, well-known
  ones; `confirmed: false` when the date is estimated from the lunar calendar or last year's dates; a source
  URL each; hi/ta name + desc).
- New page `apps/web/src/pages/[...lang]/festivals.astro` (en/hi/ta): month-by-month list, filter by month and
  by region/state, each linking to the destination page, "estimated date" label when not confirmed.
- A small "Festivals here" section on the destination page `apps/web/src/pages/[...lang]/d/[id].astro`
  (minimal edit; other workers also touch this page).
- Engine: in `packages/engine/src/rank.ts`, a reason when a festival at the destination overlaps the query
  month (e.g. `reason.festival` "Hornbill Festival happens in Dec") + its key in `messages.ts` and the web
  `engine.json` (en/hi/ta). Small score bump only (≤ the highlight weight). Tests.
  (A parallel ROADS worker edits `travel.ts` – don't touch it.)
- `apps/web/src/i18n/locales/{en,hi,ta}/festivals.json`.
- Tell the lead the header/home link you'd like (lead owns Base.astro).

## Check
Golden tests still pass; screenshots of /festivals at 360 px (en + hi).
