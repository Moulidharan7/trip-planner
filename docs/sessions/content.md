# Worker brief – CONTENT: Hindi/Tamil destination text + fact-check the top destinations

Read `docs/sessions/README.md` first.

## Goal
Hindi/Tamil pages translate the UI but destination text (about, note, place descriptions) is English.
Also every destination shows "Draft – not yet verified".

## Already done (lead)
Schema fields on each destination: `tr: { hi?: {about?, note?, placeDesc?: string[]}, ta?: {...} }`
(`placeDesc[i]` translates `places[i].desc`; length must equal `places.length`) and `checkedOn: "YYYY-MM-DD"`
(only together with `verified: true`). `build.ts` validates both.

## You own
- Existing files `data/curated/destinations/*.yaml` – only the `tr`, `verified`, `checkedOn` fields and
  factual fixes to existing fields. (A parallel worker adds NEW destination files – don't touch new files.)
- Rendering: `apps/web/src/pages/[...lang]/d/[id].astro` – show `tr[lang]` text with English fallback
  (place names stay as-is). Keep edits minimal: a parallel VIRALITY worker edits the `<head>`/weather part
  of this page.
- `apps/web/src/i18n/locales/{en,hi,ta}/destination.json` – draft/checked badge strings.

## Requirements
1. **Translations for all 112 destinations** (hi + ta): `about`, `note` (if present), `placeDesc`.
   Natural, simple, everyday Hindi/Tamil (not Sanskritised/literary); keep proper nouns recognisable; keep
   numbers/units. Commit in batches (e.g. per 20 destinations).
2. **Fact-check the 25 most important destinations** (the ones most likely to rank for the 8 metros:
   e.g. coorg, ooty, munnar, kodaikanal, pondicherry, mahabalipuram, goa, gokarna, hampi, mysuru, lonavala,
   mahabaleshwar, alibaug, rishikesh, manali, shimla, mussoorie, nainital, jaipur, udaipur, agra, darjeeling,
   gangtok, puri, rann-of-kutch – adjust to ids that exist). For each: cross-check best months, peak months,
   closures, altitude, airport/railhead + drive hours, permits and each place's description against at least
   two public sources (Wikipedia, Wikivoyage, official tourism/government pages). Fix errors, then set
   `verified: true` and `checkedOn`. List every factual change in your report.
3. Badge wording must be honest: verified pages say e.g. "Facts checked against public sources · <date>",
   unverified keep a softer "Draft – details may change". en/hi/ta.

## Check
`pnpm validate` (catches placeDesc length mismatches), and screenshots of one hi and one ta destination page.
