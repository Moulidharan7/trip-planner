# Worker brief – E2E: Playwright smoke tests in CI

Read `docs/sessions/README.md` first.

## Goal
Automated browser tests so a redesign or refactor can't silently break the main flows.

## You own
- `e2e/**` (new, repo root or `apps/web/e2e/` – your choice), `playwright.config.ts`, root/`apps/web`
  `package.json` scripts + devDependency `@playwright/test` (add with pnpm), `.github/workflows/ci.yml`
  (add an e2e job), `.gitignore` entries for Playwright output.

## Requirements
- Run against the **production build**: `pnpm build` then serve with `wrangler dev` from `workers/api`
  (serves `apps/web/dist` + `/api/*` with a **local** D1; apply migrations with
  `wrangler d1 migrations apply kahaan-chalein --local` first) so API flows are real. Never use `--remote`.
- Mobile viewport 360×780 (one desktop smoke run is enough). Use role/label/text selectors, not CSS classes
  (styling changes often).
- Flows (keep it to ~10 focused tests, < 3 min total):
  1. Home → pick city via the picker (type "beng", choose Bengaluru) → 2 days → Family → Find trips →
     results list shows ≥5 cards with match % → open first → destination page shows plan.
  2. Natural-language box: "chennai 3 days beach" → results URL has c=chennai&d=3.
  3. Town search: type "whitef" → pick Whitefield → results heading mentions Whitefield.
  4. Results map toggle shows the map with dots.
  5. Destination page: weather widget either renders or is absent without errors (mock `/api/weather`
     with `page.route` for determinism); "Report a problem" opens /feedback; submit feedback succeeds.
  6. Long weekends page lists 2027 windows; tapping one goes to results with lw=1.
  7. Festivals page filter by month changes the count.
  8. Group vote: create poll with 2–3 places → open vote link in a second context → vote → results show tally.
  9. Sign-in: /signin shows passkey option; passkey sign-up with CDP virtual authenticator → /account shows
     the user → sign out.
  10. Offline: after visiting a destination, `context.setOffline(true)` → reload shows the page; an unvisited
      page shows the offline page.
  - No horizontal scroll at 360 px on home/results/destination; no uncaught page errors in any test.
- CI: new job (after the existing build job or in the same job) installing Chromium with
  `pnpm exec playwright install --with-deps chromium`, upload the HTML report as an artifact on failure.
  Locally, Playwright browsers may be missing – you can run locally with system Chrome via
  `channel: "chrome"` behind an env flag (CI uses bundled chromium).

## Check
Show the local run output (all green) and the CI job YAML.
