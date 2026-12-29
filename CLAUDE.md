# CLAUDE.md

India trip-finder web app for public use. **Read `PLAN.md` before any work** – it holds the agreed
product scope, data sources, architecture, engine logic and roadmap.

## Ground rules

- **₹0 budget:** free and open-source data/infrastructure only (OpenStreetMap extracts, Wikidata, Wikipedia,
  Wikivoyage, Wikimedia pageviews, NASA POWER, MET Norway, OpenFreeMap/MapLibre, Cloudflare Pages/Workers/D1,
  GitHub Actions). **No paid APIs, no API keys that cost money.**
- **Out of scope:** hotel prices, bookings, fares, sponsored rankings.
- **Accounts are optional (decided 29 Dec 2026):** the app is fully usable signed out; sign-in (Google, email
  magic link, passkey) only adds sync (saved trips, my polls, prefs). Never gate content behind login. Store
  the minimum personal data; offer account deletion; privacy page required.
- **Static-first:** pre-compute data in the pipeline; do not call public Overpass/OSRM servers from the browser.
- Stack: Astro + TypeScript + Preact islands, MapLibre, Cloudflare Worker + D1, Vitest, Playwright.
- **Platform:** mobile-first PWA (design for 360 px Android first, offline saved trips). Play Store later via
  Trusted Web Activity (Bubblewrap) – keep the PWA Lighthouse-installable. No native app code.
- **Hosting:** Cloudflare Pages (site), Workers + D1 (weather proxy, votes, OG images), GitHub Actions (pipeline).
  Stay under the Pages free-plan file limit (~20k files) – see `PLAN.md` §9.
- Keep `packages/engine` pure and fully unit-tested.
- Respect data licences: show attribution (OSM ODbL, CC BY-SA text, per-photo credits, MET Norway CC BY 4.0).
- **v3 lean build** (top of `PLAN.md`) overrides older sections: curated data only, no heavy pipelines yet.
- **Contract:** `packages/schema/src/index.ts` (Zod + types) is shared by data, engine, web and worker. Only the
  lead changes it. `packages/engine/src/index.ts` exports are the engine's public API – keep signatures stable.
- **Data:** `data/curated/**` (YAML) → `pnpm data` → `data/generated/bundle.json` (gitignored). `pnpm validate` in CI.
- **i18n:** strings in `apps/web/src/i18n/locales/<lang>/<feature>.json` (one file per feature); hi/ta fall back to en.
- **Resilience:** the static site must work when the Worker is down. Never put secrets in the repo (public).
- **Git identity:** personal account only – author `Moulidharan7 <moulistark2008@gmail.com>`,
  remote `git@github-personal:Moulidharan7/trip-planner.git`. Never the office account.
- **Toolchain:** run everything through `pnpm` (pins Node 24); no Homebrew, no Docker.
- `data/hills.js` is the original source; the YAML files in `data/curated/destinations/` are now the truth.
