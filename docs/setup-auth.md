# Setting up sign-in (owner guide)

Sign-in is **optional**: Trippick works fully without an account. Signing in only syncs saved trips,
"My polls" and the home city across devices.

| Method | Needs setup? | Switches on when |
|---|---|---|
| Passkey (fingerprint / face / screen lock) | No | Always on |
| Google | Yes – step 1 | `GOOGLE_CLIENT_ID` var **and** `GOOGLE_CLIENT_SECRET` secret are set |
| Email magic link | Yes – step 2 | `EMAIL_FROM` var **and** `BREVO_API_KEY` secret are set |

The sign-in page asks the Worker (`GET /api/auth/config`) and only shows the methods that are switched on.
Everything here is free. Use your **personal** Google account, never the office one.

> Secrets go in with `wrangler secret put`. **Never** write them in `wrangler.jsonc`, `.dev.vars` that you
> commit, or anywhere else in the repo: the repo is public.

Run every command from the repo root.

---

## 0. One-time: create the new database tables

```bash
pnpm --filter @kc/api exec wrangler d1 migrations apply kahaan-chalein --remote
```

This adds the tables from `workers/api/migrations/0002_auth.sql` (users, sessions, passkeys, feedback, …).
Then deploy as usual. Passkeys work straight away.

---

## 1. Google sign-in

1. Open <https://console.cloud.google.com/> and sign in with your personal Google account.
2. Click the project picker at the top → **New project** → name it `Trippick` → **Create**, then select it.
3. Left menu → **APIs & Services** → **OAuth consent screen** (it may be called **Google Auth Platform → Branding**).
   - User type: **External**.
   - App name: `Trippick`. User support email: your email. Developer contact: your email.
   - App home page: `https://trippick.kc-api.workers.dev`
   - Privacy policy: `https://trippick.kc-api.workers.dev/privacy`
   - Scopes (**Data access**): add `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Nothing else.
     These are "non-sensitive" scopes, so Google does not need to review the app.
4. **Credentials** (or **Clients**) → **Create credentials** → **OAuth client ID**.
   - Application type: **Web application**. Name: `Trippick web`.
   - **Authorised JavaScript origins**:
     - `https://trippick.kc-api.workers.dev`
     - `http://localhost:8787` (only for local testing)
   - **Authorised redirect URIs**:
     - `https://trippick.kc-api.workers.dev/api/auth/google/callback`
     - `http://localhost:8787/api/auth/google/callback` (only for local testing)
   - **Create**. Copy the **Client ID** and the **Client secret**.
5. Put the Client ID (it is public, not a secret) into `workers/api/wrangler.jsonc`:
   ```jsonc
   "GOOGLE_CLIENT_ID": "1234567890-abc...apps.googleusercontent.com",
   ```
   (or give it to the lead to commit).
6. Set the secret (it asks you to paste it – it is never shown or stored in the repo):
   ```bash
   pnpm --filter @kc/api exec wrangler secret put GOOGLE_CLIENT_SECRET
   ```
7. Back on the consent screen (**Audience**), click **Publish app** so the status is **In production**.
   While it says "Testing", only the test users you list can sign in.
8. Deploy. Open `/signin` – "Continue with Google" appears.

If you move to your own domain later, add the new origin and redirect URI in step 4.

---

## 2. Email magic link (Brevo)

1. Create a free account at <https://www.brevo.com/> (free plan: 300 emails a day).
2. **Senders, domains & dedicated IPs** → **Senders** → **Add a sender** → use an address you can read
   (e.g. your Gmail) → confirm the email Brevo sends you.
3. **SMTP & API** → **API keys** → **Generate a new API key** → name it `trippick` → copy it.
4. Set the sender address in `workers/api/wrangler.jsonc` (public, not a secret):
   ```jsonc
   "EMAIL_FROM": "you@example.com",
   "EMAIL_FROM_NAME": "Trippick",
   ```
5. Set the API key as a secret:
   ```bash
   pnpm --filter @kc/api exec wrangler secret put BREVO_API_KEY
   ```
6. Deploy. The sign-in page now shows the email box.

Notes:
- Emails from a Gmail sender address may land in Spam or Promotions. Deliverability is much better with
  your own domain later (Brevo → **Domains** → add the DNS records it shows).
- People always see "check your inbox", whether or not they already have an account. A link works once
  and expires after 15 minutes.
- Limits: 4 emails per address and 10 per network per hour.

---

## 3. Passkeys – nothing to set up

Passkeys are tied to the site's domain (`trippick.kc-api.workers.dev`). **If you move to a custom domain,
existing passkeys stop working there.** People then sign in another way (or create a new passkey) and can
add a passkey again on the account page. Google and email sign-ins carry over to the new domain.

---

## 4. Reading feedback

The "Report a problem" links and the `/feedback` page save messages in the database (no email is sent).
To read the newest 50:

```bash
pnpm --filter @kc/api exec wrangler d1 execute kahaan-chalein --remote --command \
  "SELECT datetime(created_at/1000, 'unixepoch') AS at, kind, page, contact, message FROM feedback ORDER BY created_at DESC LIMIT 50"
```

Feedback older than a year is deleted automatically by the daily clean-up.

---

## 5. Local testing (optional)

```bash
pnpm build                                                     # site that wrangler serves
pnpm --filter @kc/api exec wrangler d1 migrations apply kahaan-chalein --local
pnpm --filter @kc/api exec wrangler dev --local                # http://localhost:8787
```

Open <http://localhost:8787/signin> (use `localhost`, not `127.0.0.1`: passkeys need a domain name).
Passkeys work there. To try Google or email locally, put **test** values in `workers/api/.dev.vars`
(it is git-ignored – never commit it):

```
GOOGLE_CLIENT_SECRET=...
BREVO_API_KEY=...
```

Plus `GOOGLE_CLIENT_ID` / `EMAIL_FROM` in `wrangler.jsonc` as above.

---

## What is stored (summary – the full text is on `/privacy`)

- Email (Google or email link), name and profile photo link (Google only), passkey **public** keys.
- Saved trips and preferences (home city/town, language). The GPS position from "Use my location" is never uploaded.
- Which polls a user created. Sessions: only a SHA-256 hash of the token, a coarse device label and dates.
- "Delete my account" on `/account` removes all of it at once.
