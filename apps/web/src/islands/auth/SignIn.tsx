/**
 * Sign-in card for /signin. Shows only the methods the Worker reports as enabled (GET /api/auth/config):
 * Google, passkey (always) and email magic link. Handles ?next=, ?error= (from the Google callback) and
 * #verify=<token> (magic link). When the API is down it says so and the app stays usable.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import {
  API_URL,
  announce,
  api,
  clearMeCache,
  getMe,
  langHref,
  makeT,
  postJson,
  safeNext,
  type AuthConfig,
  type Lang,
  type Me,
  type T,
} from "../../lib/account";
import { loginPasskey, passkeysSupported, registerPasskey, type PasskeyOutcome } from "./passkey";

export interface SignInProps {
  lang: Lang;
  strings: Record<string, string>;
}

type View = "loading" | "down" | "ready" | "sent" | "verifying" | "done" | "already";

const KNOWN_ERRORS = new Set([
  "network", "rate_limited", "link", "link_invalid", "google", "cancelled", "expired", "unavailable", "passkey_failed",
  "passkey_unknown", "passkey_exists", "passkey_cancelled", "send_failed", "invalid", "email", "signed_out",
]);
const errorText = (t: T, code: string) => t(KNOWN_ERRORS.has(code) ? `auth.error.${code}` : "auth.error.generic");

export default function SignIn({ lang, strings }: SignInProps) {
  const t = makeT(strings);
  const [view, setView] = useState<View>("loading");
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "passkey" | "create" | "email">("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [webauthn, setWebauthn] = useState(true);
  const next = useRef("/");
  const errorRef = useRef<HTMLParagraphElement>(null);

  const home = langHref("/", lang);

  async function finish(to?: string) {
    setView("done");
    clearMeCache();
    const fresh = await getMe(true);
    if (fresh && fresh !== "offline") announce(fresh);
    // merge local saved trips with the account before leaving (bounded wait)
    await Promise.race([
      import("../../lib/accountSync").then((m) => m.syncAll(lang, true)).catch(() => undefined),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    location.assign(safeNext(to ?? next.current, home));
  }

  async function loadConfig() {
    setView("loading");
    const r = await api<AuthConfig>("/api/auth/config");
    if (!r.ok) {
      setView("down");
      return;
    }
    setConfig(r.data);
    const m = await getMe(true);
    if (m && m !== "offline") {
      setMe(m);
      setView("already");
      return;
    }
    setView("ready");
  }

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    next.current = safeNext(q.get("next"), home);
    const err = q.get("error");
    if (err) setError(err);
    passkeysSupported().then(setWebauthn);

    const hash = new URLSearchParams(location.hash.slice(1));
    const token = hash.get("verify");
    if (token) {
      // remove the token from the address bar/history right away
      history.replaceState(null, "", location.pathname + location.search);
      setView("verifying");
      postJson<{ next: string; lang: Lang }>("/api/auth/email/verify", { token }).then((r) => {
        if (r.ok) void finish(r.data.next);
        else {
          setError(r.code);
          void loadConfig();
        }
      });
      return;
    }
    void loadConfig();
  }, []);

  // Passkey autofill (conditional UI) on the email field, when the browser supports it.
  useEffect(() => {
    if (view !== "ready" || !config?.email || !webauthn) return;
    let cancelled = false;
    loginPasskey(true).then((r) => {
      if (!cancelled && r.ok) void finish();
    });
    return () => {
      cancelled = true;
    };
  }, [view, config?.email, webauthn]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function onPasskey(kind: "passkey" | "create") {
    setError("");
    setBusy(kind);
    const r: PasskeyOutcome = kind === "passkey" ? await loginPasskey() : await registerPasskey(name.trim() || undefined);
    setBusy("");
    if (r.ok) return void finish();
    if (r.code === "aborted") return;
    if (kind === "passkey" && (r.code === "passkey_cancelled" || r.code === "passkey_unknown")) setShowCreate(true);
    setError(r.code);
  }

  async function onEmail(e: Event) {
    e.preventDefault();
    setError("");
    const v = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) return setError("email");
    setBusy("email");
    const r = await postJson("/api/auth/email/start", { email: v, next: next.current, lang });
    setBusy("");
    if (r.ok) setView("sent");
    else setError(r.code === "invalid" ? "email" : r.code);
  }

  const card = "rounded-3xl bg-white p-5 shadow-xl shadow-orange-900/5 ring-1 ring-stone-200 sm:p-7";
  const btn =
    "flex min-h-12 w-full items-center justify-center gap-3 rounded-full px-5 font-semibold transition disabled:cursor-wait disabled:opacity-60";

  if (view === "loading" || view === "verifying" || view === "done") {
    return (
      <div class={card} aria-busy="true">
        <p class="sr-only" role="status">
          {view === "loading" ? t("auth.signin.loading") : view === "verifying" ? t("auth.signin.verifying") : t("auth.signin.done")}
        </p>
        {view === "loading" ? (
          <div class="space-y-3" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} class="h-12 animate-pulse rounded-full bg-stone-100" />
            ))}
          </div>
        ) : (
          <div class="flex flex-col items-center gap-3 py-6 text-center" aria-hidden="true">
            <span class="size-10 animate-spin rounded-full border-4 border-orange-100 border-t-brand" />
            <p class="font-semibold">{view === "verifying" ? t("auth.signin.verifying") : t("auth.signin.done")}</p>
          </div>
        )}
      </div>
    );
  }

  if (view === "down") {
    return (
      <div class={card} role="alert">
        <h2 class="text-lg font-bold">{t("auth.signin.down.title")}</h2>
        <p class="mt-2 text-sm text-muted">{t("auth.signin.down.body")}</p>
        <div class="mt-5 flex flex-col gap-3 sm:flex-row">
          <button type="button" class={`${btn} bg-brand text-white hover:bg-brand-dark sm:w-auto`} onClick={loadConfig}>
            {t("auth.signin.retry")}
          </button>
          <a href={next.current} class={`${btn} ring-1 ring-stone-300 hover:bg-stone-50 sm:w-auto`}>
            {t("auth.signin.skip")}
          </a>
        </div>
      </div>
    );
  }

  if (view === "already" && me) {
    return (
      <div class={card}>
        <p class="text-lg font-bold">{t("auth.signin.already", { name: me.user.name || me.user.email || t("auth.account.noName") })}</p>
        <div class="mt-5 flex flex-col gap-3">
          <a href={next.current} class={`${btn} bg-brand text-white hover:bg-brand-dark`}>
            {t("auth.signin.continue")}
          </a>
          <a href={langHref("/account", lang)} class={`${btn} ring-1 ring-stone-300 hover:bg-stone-50`}>
            {t("auth.signin.goAccount")}
          </a>
        </div>
      </div>
    );
  }

  if (view === "sent") {
    const gmail = /@(gmail|googlemail)\.com$/i.test(email.trim());
    return (
      <div class={card} role="status">
        <div class="mx-auto grid size-14 place-items-center rounded-full bg-orange-50 text-brand" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="size-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 7 9 6 9-6" />
          </svg>
        </div>
        <h2 class="mt-4 text-center text-xl font-bold">{t("auth.signin.sent.title")}</h2>
        <p class="mt-2 text-center text-sm">{t("auth.signin.sent.body", { email: email.trim() })}</p>
        {gmail && (
          <a
            href="https://mail.google.com/mail/u/0/#search/from%3ATrippick+in%3Aanywhere+newer_than%3A1d"
            target="_blank"
            rel="noopener noreferrer"
            class={`${btn} mt-5 bg-brand text-white hover:bg-brand-dark`}
          >
            {t("auth.signin.sent.gmail")}
          </a>
        )}
        <p class="mt-4 text-center text-xs text-muted">{t("auth.signin.sent.spam")}</p>
        <button
          type="button"
          class="mx-auto mt-3 flex min-h-11 items-center px-3 text-sm font-semibold text-brand-dark underline"
          onClick={() => setView("ready")}
        >
          {t("auth.signin.sent.again")}
        </button>
      </div>
    );
  }

  const googleHref = `${API_URL}/api/auth/google/start?${new URLSearchParams({ next: next.current, lang })}`;
  return (
    <div class={card}>
      <h2 class="text-lg font-bold">{t("auth.signin.cardTitle")}</h2>
      {error && (
        <p ref={errorRef} tabIndex={-1} role="alert" class="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {errorText(t, error)}
        </p>
      )}

      <div class="mt-4 flex flex-col gap-3">
        {config?.google && (
          // Google branding: white button, grey border, standard "G" mark, "Continue with Google".
          <a
            href={googleHref}
            class={`${btn} border border-[#747775] bg-white text-[#1f1f1f] hover:bg-[#f8f9fa]`}
            style={{ fontFamily: "Roboto, 'Noto Sans', system-ui, sans-serif" }}
          >
            <GoogleMark />
            {t("auth.signin.google")}
          </a>
        )}

        {webauthn ? (
          <button
            type="button"
            class={`${btn} bg-ink text-white hover:bg-stone-800`}
            disabled={busy !== ""}
            onClick={() => onPasskey("passkey")}
            aria-describedby="passkey-hint"
          >
            <FingerprintIcon />
            {busy === "passkey" ? t("auth.signin.working") : t("auth.signin.passkey")}
          </button>
        ) : (
          <p class="text-sm text-muted">{t("auth.signin.noPasskeySupport")}</p>
        )}
        {webauthn && (
          <p id="passkey-hint" class="-mt-1 text-center text-xs text-muted">
            {t("auth.signin.passkeyHint")}
          </p>
        )}

        {webauthn &&
          (showCreate ? (
            <div class="rounded-2xl bg-orange-50/60 p-4 ring-1 ring-orange-100">
              <p class="text-sm font-semibold">{t("auth.signin.passkeyNone")}</p>
              <label class="mt-3 block text-sm" for="pk-name">
                {t("auth.signin.nameLabel")}
              </label>
              <input
                id="pk-name"
                type="text"
                autocomplete="name"
                maxLength={60}
                value={name}
                placeholder={t("auth.signin.namePlaceholder")}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
                class="mt-1 min-h-11 w-full rounded-xl bg-white px-3 ring-1 ring-stone-300 focus:ring-2 focus:ring-brand"
              />
              <button
                type="button"
                class={`${btn} mt-3 bg-brand text-white hover:bg-brand-dark`}
                disabled={busy !== ""}
                onClick={() => onPasskey("create")}
              >
                {busy === "create" ? t("auth.signin.working") : t("auth.signin.passkeyCreate")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              class="mx-auto -mt-1 flex min-h-11 items-center px-3 text-sm font-semibold text-brand-dark hover:underline"
              onClick={() => setShowCreate(true)}
            >
              {t("auth.signin.passkeyNew")}
            </button>
          ))}
      </div>

      {config?.email && (
        <>
          <div class="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-muted" aria-hidden="true">
            <span class="h-px flex-1 bg-stone-200" />
            {t("auth.signin.or")}
            <span class="h-px flex-1 bg-stone-200" />
          </div>
          <form onSubmit={onEmail} noValidate>
            <label for="signin-email" class="block text-sm font-semibold">
              {t("auth.signin.emailLabel")}
            </label>
            <input
              id="signin-email"
              type="email"
              inputMode="email"
              autocomplete="username webauthn"
              required
              value={email}
              placeholder={t("auth.signin.emailPlaceholder")}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              class="mt-1 min-h-12 w-full rounded-xl px-4 ring-1 ring-stone-300 focus:ring-2 focus:ring-brand"
            />
            <button type="submit" class={`${btn} mt-3 bg-brand text-white hover:bg-brand-dark`} disabled={busy !== ""}>
              {busy === "email" ? t("auth.signin.sending") : t("auth.signin.emailSend")}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" class="size-5 shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function FingerprintIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
      <path d="M12 11v3a9 9 0 0 1-1.5 5" />
      <path d="M8.5 13.5V11a3.5 3.5 0 0 1 7 0v2" />
      <path d="M15.5 16.5a13 13 0 0 1-.9 3.5" />
      <path d="M5.2 15.5c.2-1.1.3-2.3.3-4.5a6.5 6.5 0 0 1 11.1-4.6" />
      <path d="M18.4 9.2c.1.6.1 1.2.1 1.8 0 1.2 0 2.3-.2 3.4" />
      <path d="M3.5 8.5A9.5 9.5 0 0 1 12 2.5" />
    </svg>
  );
}
