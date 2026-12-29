# Kahaan Chalein? 🧭

**Where should we go?** Tell us your city, how many days you have and who's coming – we'll suggest where in
India to go, how to fit it in and what to see. Free, honest, no bookings, works offline.

- 🗺️ Trips ranked for *your* days, group (family / friends / couple / solo, with kids or seniors), season and interests
- 📅 Long-weekend planner for 2027 with "take N leaves, get M days" bridges
- 🗳️ Group vote over WhatsApp – no login
- 🇮🇳 English · हिन्दी · தமிழ்

## Develop

```bash
corepack enable pnpm   # pnpm 10; the repo pins Node 24 via pnpm
pnpm install
pnpm dev               # builds data, starts the site at http://localhost:4321
pnpm test              # engine + worker tests
pnpm validate          # check data/curated/** against the schema
```

Structure: `apps/web` (Astro PWA) · `packages/engine` (ranking, travel, itinerary, long weekends) ·
`packages/schema` (shared Zod contract) · `workers/api` (Cloudflare Worker + D1 for votes) ·
`data/curated` (destinations, cities, holidays as YAML).

## Contribute data

Every destination is a YAML file in `data/curated/destinations/`. Fix a fact, add a place, open a PR –
CI validates it. Found a problem in the app? Use "Report a problem" on any page.

## Licences

Code: MIT. Curated data: CC BY-SA 4.0. Map data © OpenStreetMap contributors (ODbL).
Text from Wikipedia/Wikivoyage: CC BY-SA. Photos: per-photo credit (Wikimedia Commons).
See `PLAN.md` for the product plan.
