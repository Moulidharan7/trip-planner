# Worker: GROUP VOTE (Worker API + vote UI)

**Owns:** `workers/api/**`, `apps/web/src/components/vote/**`, `apps/web/src/pages/[...lang]/vote/**`,
locales `vote.json`. One Cloudflare Worker serves the static site and `/api/*` (see `workers/api/wrangler.jsonc`;
keep `assets` config and the catch-all to `ASSETS`). D1 binding `DB`.

## API (Hono, under `/api`)
- `POST /api/polls` `{title, creatorName, options: destinationId[2..5], originId?, days?, month?, turnstileToken?}`
  → `{id, adminToken}`; id = 10-char unguessable (crypto). Verify Turnstile only if `TURNSTILE_SECRET` is set.
- `GET /api/polls/:id` → poll, options, tallies (👍/👎 per option), voters (name, note, time). 404 when expired.
- `POST /api/polls/:id/votes` `{voterName, votes: {[destinationId]: 1 | -1}, note?}` → upsert per
  (poll, lower(voterName)). Max 30 voters per poll.
- Validation with zod (add `zod` to workers/api), length limits (names ≤ 40, note ≤ 200, title ≤ 80),
  JSON only, consistent error shape `{error: {code, message}}`. Never return raw HTML; the UI renders text.
- Rate limit per IP (`CF-Connecting-IP`): ≤ 10 polls/hour, ≤ 60 votes/hour (D1 table or counts).
- Polls expire after 60 days; add `"triggers": {"crons": ["0 3 * * *"]}` and a `scheduled` handler that deletes
  expired polls (privacy – DPDP).
- CORS only for `ALLOWED_ORIGINS` (local dev: Astro on :4321 → wrangler dev on :8787). In production the site and
  API share one origin.
- `migrations/0001_init.sql`. Test locally: `pnpm --filter @kc/api exec wrangler d1 migrations apply kahaan-chalein --local`,
  `wrangler dev`, and a `scripts/smoke.sh` curl script (create → vote ×3 → results). Vitest for the pure
  validation/tally functions. **Do not deploy and do not run remote D1 commands.**

## Web
- `AddToVote` (contract): toggles destination in a shortlist (localStorage `kc.shortlist`, max 5) and shows a
  floating bar "Vote with friends (n)" → `/vote/new` when ≥ 2.
- `/vote/new`: shortlist (names from `loadBundle()`), title, your name, create → share via `ShareBar`
  (contract) with WhatsApp text "Vote where we go 🗳️ …".
- `/vote?id=…` (static page, client fetch): 👍/👎 per option, name, optional note, results bars, winner
  highlighted, refresh on focus and every 30 s while visible (stop after 10 min), clear message if the API is
  unreachable (the rest of the site keeps working). Winner card via `ShareBar` card.
- API base URL: `import.meta.env.PUBLIC_API_URL ?? ""` (same origin) – use `API_URL` from `lib/data.ts`.
