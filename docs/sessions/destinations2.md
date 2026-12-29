# Worker brief – DESTINATIONS 2: fill the coverage gaps (+60)

Read `docs/sessions/README.md` first and look at 5 existing files in `data/curated/destinations/` for the
format and quality bar (schema: `packages/schema/src/index.ts` → `Destination`).

## Goal
112 destinations today, concentrated near the 8 metros. Add **~60 well-known, realistic** destinations where
coverage is thin: North-East (Meghalaya, Arunachal, Nagaland, Assam), Odisha, Madhya Pradesh & Chhattisgarh,
Rajasthan beyond Jaipur/Udaipur, Gujarat, coastal Karnataka & Konkan, Andhra & Telangana, Kerala beyond
Munnar/Alleppey, Uttarakhand/Himachal offbeat, J&K/Ladakh, Andaman. Check `ls data/curated/destinations`
first – no duplicates or near-duplicates (e.g. "Ooty" vs "Udhagamandalam").

## You own
NEW files only in `data/curated/destinations/` (a parallel CONTENT worker edits the existing ones).

## Requirements
- Every field filled honestly from public sources (Wikipedia/Wikivoyage/official tourism), `source` URL,
  `verified: false`, ≥3 places with types/descriptions, sensible `fit`, `best`/`peak` months, closures
  (e.g. monsoon, snow), `stayAltitudeM`, nearest `airport`/`railhead` with drive hours, permits (ILP/PAP).
- Photos: run `pnpm --filter @kc/schema photos` (Wikipedia/Wikidata → Commons, free licences only, with
  author/licence) and keep only correct photos (open the URL and sanity-check the subject).
- Commit in batches of ~15.

## Check
`pnpm validate` + engine golden tests still pass (`pnpm test`). Report counts by state/landscape.
