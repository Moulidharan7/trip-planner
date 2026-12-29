# Worker: DATA (curated destinations)

**Owns:** NEW files `data/curated/destinations/<id>.yaml` for exactly the ids in your list (other data workers
have other lists – never create ids outside yours). Do not edit existing files.

For each destination write a YAML file that passes the schema in `packages/schema/src/index.ts`
(look at `data/curated/destinations/ooty.yaml` and `coorg.yaml` as examples):
- `id` = file name; accurate `lat`/`lng` (town centre, 2 decimals); `state` code; `cat` (hills, beach, forest,
  desert, backwaters, plains); `interests`; `fit` 0–5 incl. `kids`/`seniors` (be honest: treks, steps,
  altitude, safety); `best` and `peak` months; `highlights` (e.g. monsoon, festival, wildlife, blooms) and
  `closures` (e.g. national parks closed in monsoon – `hard: true` only if the trip makes no sense);
  `days` [min, ideal]; `budget` tier 1–3; `stayAltitudeM`; `remote`; nearest commercial `airport` (IATA,
  name, driveHours) and `railhead` (station code, name, driveHours); `about` (1–2 lines, your own words);
  `note`/`permits` when useful; 6–8 real `places` with type + one-line description (your own words);
  `source` = an English Wikipedia URL that exists (check: `curl -s -o /dev/null -w "%{http_code}" <url>` → 200);
  `verified: false`.
- Facts must be real and conservative. If unsure about a detail, leave the optional field out.
- Run `pnpm validate` until it passes, then `pnpm --filter @kc/schema run photos` (adds Commons photos only to
  files without one), then `pnpm validate` again. Commit (one or a few commits).

Report: how many files, which got no photo, any facts you were unsure about.

## Id lists (one per data worker)
- **data-south** (KA, KL, TN, PY, islands): nandi-hills, mysuru, sakleshpur, kabini, bandipur, hampi, yelagiri,
  hogenakkal, lepakshi, dandeli, gokarna (Gokarna & Murudeshwar), udupi, pondicherry, mahabalipuram,
  kolli-hills, thanjavur, madurai, rameswaram, kanyakumari, varkala, kovalam, alleppey (Alleppey & Kumarakom),
  fort-kochi, thekkady, athirappilly (Athirappilly & Valparai), andaman, lakshadweep
- **data-west** (MH, GA, TG, AP): alibaug, matheran, igatpuri (Igatpuri & Bhandardara), kolad, tarkarli
  (Tarkarli & Malvan), ganpatipule, ajanta-ellora, shirdi, north-goa, south-goa, ananthagiri-hills,
  warangal, srisailam, bidar, tirupati, gandikota, visakhapatnam
- **data-north** (DL region, RJ, UP, UK, HP, PB, JK, MP): agra, jaipur, udaipur, jodhpur, jaisalmer, pushkar,
  ranthambore, jim-corbett, mathura-vrindavan, varanasi, khajuraho, orchha, kanha, bandhavgarh, amritsar,
  kasauli, lansdowne, bir-billing, chopta, jibhi (Jibhi & Tirthan Valley), kedarnath, vaishno-devi
- **data-east** (WB, OR, NE, GJ, BR): digha (Digha & Mandarmani), sundarbans, shantiniketan, puri (Puri & Konark),
  chilika, pelling, kalimpong, dooars, kaziranga, majuli, ziro, rann-of-kutch, gir, dwarka (Dwarka & Somnath),
  saputara, statue-of-unity, diu, bodh-gaya
