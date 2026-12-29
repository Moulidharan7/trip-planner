# Worker brief – ENGINE TUNING: rankings must feel right to a real Indian traveller

Read `docs/sessions/README.md` first.

## Why
With 175 destinations and real road times, several top lists are now unrealistic (lead probes, 29 Dec):
- Hyderabad · 3 days · family · Jan → #1 Mahabaleshwar (10.5 h road), Lonavala 11 h, Matheran 12 h in top 4.
- Mumbai · 2 days · friends · Jul → Champaner 8 h, Polo Forest 11.5 h, Ananthagiri 12 h in the top 8.
- Kolkata · 4 days · family · Oct → #1 Jodhpur by flight, Kasauli/Agra/Madurai flights; Puri/Digha/Sundarbans absent.
- Chennai · 2 days · family → Mysuru 8.5 h, Bandipur 10 h in top 8. Bengaluru · 2 days → 9 h night trains in top 5.
- Bengaluru · 3 days · family · Jan → Coorg #55, Chikmagalur #72 (peak + "tight" penalties dominate).
- Delhi · 10 days · friends · Jul → Ladakh #18, Spiti #53 (golden test temporarily widened to top 20).
Probe script example: `/private/tmp/claude-502/-Users-mkand13-trip-planner/0cdb7061-cc31-42c6-b1ef-baa09a167cb5/scratchpad/probe3.ts`
(run with `pnpm --filter @kc/engine exec tsx <file>` after `pnpm data`).

## You own
- `packages/engine/src/rank.ts`, `travel.ts`, `itinerary.ts` (if needed) and all engine tests.
- Light data corrections in existing `data/curated/destinations/*.yaml` **only** for clearly inflated or wrong
  `fit`, `peak`, `days`, `remote` values (document each change with a one-line reason). The 63 newest files
  (git log: "Destinations 2") were written fast and may be generous with `fit` 5s.
Keep `packages/engine/src/index.ts` signatures stable. Do not touch apps/web (other workers are editing it).

## Target behaviour (encode as golden tests – these are the product owner's expectations)
1. **Weekend (2 days):** top 5 are ≤ 6 h one-way (door to door) for every metro; at most one overnight train
   (≤ 10 h) in the top 5; nothing > 8 h by road in the top 8; no flights in the top 10.
2. **3 days:** top 5 ≤ 8 h one-way by road or one comfortable overnight train; no road trip > 9 h in the top 8;
   flights only if nothing reasonable exists.
3. **4–5 days:** flights allowed, but strong regional classics stay on top (e.g. Kolkata 4d Oct family:
   ≥2 of darjeeling, puri, digha, sundarbans, gangtok, bhubaneswar in top 5, no flight in top 3).
4. **7–10 days:** long-haul (Ladakh, Spiti, Andaman, NE) rank well in their season (Delhi 10d friends Jul:
   Ladakh or Spiti/Zanskar in top 10; restore the top-15 test).
5. Metro classics (each a golden test, top 8 unless stated):
   - Bengaluru 3d family Jan: ≥3 of coorg, chikmagalur, ooty, wayanad, yercaud, kodaikanal, sakleshpur, mysuru,
     kabini/bandipur. Coorg in top 10 (peak crowding is a warning + small penalty, not a knockout).
   - Bengaluru 2d family: nandi-hills/mysuru/lepakshi/yelagiri-type short drives dominate.
   - Chennai 2d family Jan: mahabalipuram, pondicherry, yelagiri, tirupati-type ≤ 6 h.
   - Mumbai 2d friends Jul: ≥3 of lonavala, matheran, igatpuri, kolad, malshej, bhandardara in top 5.
   - Pune 2d friends Aug: lonavala, mahabaleshwar, bhandardara, malshej, kolad-type ≤ 4 h.
   - Hyderabad 3d family Jan: ≥2 of ananthagiri-hills, srisailam, bidar, warangal, nagarjuna-sagar, hampi in top 5.
   - Delhi 3d couple Feb: ≥3 of agra, jaipur, rishikesh, mussoorie, shimla, kasauli, lansdowne, neemrana in top 8.
   - Kolkata 2d family Dec: digha, mandarmani, shantiniketan, sundarbans-type.
   - Ahmedabad 3d family Dec: ≥2 of udaipur, rann-of-kutch, saputara, mount-abu, polo-forest, statue-type in top 5.
   (Use ids that exist; if a classic is missing from the data, say so in the report instead of faking it.)
6. Keep all existing golden/unit tests meaningful; adjust only with a justification.
Principles: honest and explainable (reasons/warnings still match the score), small number of clear knobs,
no per-destination hacks in code. Consider: stronger hours burden for short trips, overnight road (bus) less
favourable than night trains, flight penalty scaled by trip length, peak = moderate penalty, "tight" days
penalty softer when the trip is still worthwhile, cap score inflation from fit 5s.

## Check
A before/after table of top-5 for ~20 queries across all 8 metros and trip lengths in the report.
