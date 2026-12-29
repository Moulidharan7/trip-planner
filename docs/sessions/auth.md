# Worker brief – AUTH: optional sign-in (Google, email magic link, passkey) + account sync

Read `docs/sessions/README.md` first (common rules, definition of done, report format), and the
"Accounts are optional" rule in `CLAUDE.md`.

## Goal
A **proper, polished sign-in page** and optional accounts. The app stays fully usable signed out – sign-in
only adds: saved trips synced across devices, "my polls", and remembered preferences (city/place, language).
Never gate content. The static site must still work when the Worker/API is down (sign-in then shows
"temporarily unavailable"; local saved trips keep working).

## You own
- `workers/api/src/auth/**` (new), `workers/api/src/index.ts` (mount routes only – keep vote code intact),
  `workers/api/migrations/0002_auth.sql`, `workers/api/test/auth*.test.ts`, `workers/api/wrangler.jsonc`
  (non-secret vars only), `workers/api/package.json` (deps)
- `apps/web/src/pages/[...lang]/signin.astro`, `account.astro`, `privacy.astro` (new, en/hi/ta via langPaths)
- `apps/web/src/islands/auth/**`, `apps/web/src/components/auth/AccountButton.tsx` (header widget – the lead
  wires it into `Base.astro`; do not edit Base.astro)
- `apps/web/src/lib/account.ts` (new client helpers), `apps/web/src/lib/saved.ts` (add sync hooks; keep its
  current exports/behaviour for signed-out users)
- `apps/web/src/i18n/locales/{en,hi,ta}/auth.json` (new)
- `docs/setup-auth.md` (new: owner's step-by-step setup for Google + Brevo, see below)
- `apps/web/src/pages/[...lang]/feedback.astro`, `reportUrl()` in `apps/web/src/lib/client.ts` (see Feedback form)

Parallel workers: DESIGN (restyling global.css/Base.astro/shared classes) and LOCATIONS (CityPicker/Finder/
Results/TripPlan/SaveButton logic). Use existing tokens/classes (`bg-brand`, `text-muted`, rounded-2xl cards,
`ring-stone-200` …) and any shared component classes you find in `global.css`; the lead harmonises styling
at merge. Don't edit their files.

## Backend (Hono on the existing Worker + D1)
- **Tables** (migration 0002): `users` (id, email nullable unique, email_verified, name, avatar_url,
  created_at, last_seen_at), `identities` (provider google|email|passkey, provider_id, user_id),
  `passkeys` (credential_id, user_id, public_key, counter, transports, created_at), `sessions`
  (token_hash, user_id, created_at, expires_at, user_agent short), `login_tokens` (magic-link token_hash,
  email, expires_at, used), `user_data` (user_id, key e.g. "saved"|"prefs", json, updated_at).
  Optional `polls.user_id` nullable via ALTER TABLE for "my polls".
- **Sessions:** random 32-byte token, store only SHA-256 hash; cookie `__Host-tp_session` (HttpOnly, Secure,
  SameSite=Lax, Path=/, 30 days, sliding refresh). For `wrangler dev` over http use a non-`__Host-` name.
  Logout deletes the row. All state-changing routes: POST + Origin check (same origin or ALLOWED_ORIGINS).
- **Google:** OAuth 2.0 authorization-code flow with PKCE + `state` (short-lived signed/HttpOnly cookie).
  Routes: `GET /api/auth/google/start?next=/path`, `GET /api/auth/google/callback`. Exchange the code at
  `https://oauth2.googleapis.com/token` server-side; read the `id_token` claims (obtained directly from Google
  over TLS); check `iss`, `aud` = client id, `exp`, `email_verified`. Config: var `GOOGLE_CLIENT_ID`, secret
  `GOOGLE_CLIENT_SECRET`. Redirect URI: `<origin>/api/auth/google/callback`. Only allow `next` to be a
  same-site relative path (no open redirect).
- **Email magic link:** `POST /api/auth/email/start {email, next}` → token (15 min, single use, hashed) →
  email via **Brevo** transactional API (`https://api.brevo.com/v3/smtp/email`, secret `BREVO_API_KEY`,
  var `EMAIL_FROM` + `EMAIL_FROM_NAME`). `GET /api/auth/email/verify?token=` → session → redirect.
  Always answer "check your inbox" (no account enumeration). Rate-limit per IP and per email (reuse the
  existing `rate_limits` approach). Email text in the user's language (en/hi/ta), plain + simple HTML.
- **Passkeys:** WebAuthn via `@simplewebauthn/server` (works on Workers/WebCrypto) and
  `@simplewebauthn/browser` (lazy-loaded only on the sign-in/account page). RP ID = request hostname,
  RP name "Trippick". Flows: sign up with passkey (creates user without email), sign in with passkey
  (discoverable credentials / conditional UI if supported), add a passkey from the account page.
  Challenges stored short-lived (D1 row or signed cookie).
- **`GET /api/auth/config`** → which methods are enabled (Google iff `GOOGLE_CLIENT_ID` and secret set;
  email iff `BREVO_API_KEY` set; passkey always). The sign-in page shows only enabled methods.
- **Account routes:** `GET /api/me` (user or 401), `POST /api/auth/logout`, `GET/PUT /api/me/data/:key`
  (saved|prefs; size cap e.g. 64 KB; validate shape with zod), `GET /api/me/polls`, `DELETE /api/me`
  (deletes user + identities + passkeys + sessions + data; polls keep existing but lose user_id).
- Never log tokens/emails. No secrets in the repo; document `wrangler secret put` in `docs/setup-auth.md`.

## Frontend
- **`/signin`** – a beautiful front page: brand mark + "Trippick", short value line ("Save trips on all your
  devices, keep your group polls"), big buttons: "Continue with Google" (official-looking G mark, follow
  Google's branding guidelines), "Continue with a passkey" (fingerprint icon), email field + "Email me a
  sign-in link", then a clear "Continue without signing in" link. Legal line linking `/privacy`.
  States: loading, link sent (with "open Gmail" hint), errors, API down. Supports `?next=`.
- **`/account`** – profile (name/email/avatar), signed-in methods, add passkey, synced saved trips count,
  my polls (links), sign out, delete account (confirm dialog).
- **AccountButton** (for the header): signed out → "Sign in" link; signed in → avatar/initial with a menu
  (Account, Saved, Sign out). Must be tiny (no big deps), hydrate `client:idle`, and cache `/api/me` result in
  sessionStorage to avoid a request on every page. Fits the 360 px header (icon-only on narrow screens).
- **Sync** (`lib/account.ts` + `lib/saved.ts`): on sign-in, merge local `kc.saved` with server "saved"
  (union by id, newest savedAt wins) and write both; afterwards saving/removing also PUTs (debounced).
  Prefs: `kc.city`, `kc.place`, language. Signed out = today's behaviour exactly.
- **`/privacy`** – plain-language privacy policy (what we store: email/name/avatar from Google or email,
  passkey public keys, saved trips, polls; no ads, no selling, no tracking cookies; how to delete; contact
  via the in-app feedback form). en full; hi/ta may be shorter but accurate.
- All strings en/hi/ta in `auth.json`. Accessible (labels, focus, 44 px targets), 360 px.

## Feedback form (replaces GitHub "Report a problem" links – the owner does not want the source code linked)
- `POST /api/feedback {kind: "data"|"bug"|"idea", message (≤2000 chars), page (relative path), contact?}` →
  D1 table `feedback` (id, kind, message, page, contact, user_id nullable, created_at). Origin check, rate limit,
  optional Turnstile like poll creation. No email sending needed.
- `/feedback` page (en/hi/ta) + `apps/web/src/islands/auth/FeedbackForm.tsx`: prefilled `page`/`kind` from
  `?page=&kind=`; success + API-down states.
- Change `reportUrl()` in `apps/web/src/lib/client.ts` to return `/feedback?kind=data&page=…` (you own this
  one function), so every existing "Report a problem" link goes to the form. Remove `REPO_URL` usage from any
  UI you own. Never link GitHub in the UI.
- `docs/setup-auth.md`: how the owner reads feedback (`wrangler d1 execute kahaan-chalein --remote --command "SELECT … FROM feedback ORDER BY created_at DESC LIMIT 50"`).

## docs/setup-auth.md (for the owner, simple steps)
1. Google Cloud Console (personal account): create project "Trippick" → OAuth consent screen (External,
   app name, support email, scopes `openid email profile`) → Credentials → OAuth client ID (Web) →
   authorised JavaScript origin `https://trippick.kc-api.workers.dev` and redirect URI
   `https://trippick.kc-api.workers.dev/api/auth/google/callback` (+ `http://localhost:8787/...` for dev) →
   give the lead the Client ID; set the secret with `pnpm --filter @kc/api exec wrangler secret put GOOGLE_CLIENT_SECRET`.
   Note: publish the consent screen ("In production") so any Google user can sign in.
2. Brevo: free account → verify a sender email → SMTP & API → create API key →
   `wrangler secret put BREVO_API_KEY`; set `EMAIL_FROM`. Note deliverability is best with an own domain later.
3. Passkeys are bound to the domain: moving to a custom domain later means users re-add passkeys.

## Check
- Unit tests: session create/verify/expiry, magic-link single-use + expiry, `next` sanitising, origin
  check, data PUT validation, account deletion cascade; Google callback with a mocked token endpoint;
  passkey routes at least for challenge generation/validation errors.
- `wrangler dev` (local D1: `pnpm --filter @kc/api exec wrangler d1 migrations apply kahaan-chalein --local`)
  + Playwright (system Chrome, path in the README note below): sign-in page renders with only passkey enabled
  when no Google/Brevo config; passkey sign-up/sign-in with Chrome's virtual authenticator (CDP
  `WebAuthn.addVirtualAuthenticator`); saved-trip sync between two browser contexts; sign out; delete account.
- Home page first-load JS stays within budget (AccountButton tiny; simplewebauthn only on signin/account).
