/**
 * Header account widget. Signed out → "Sign in" link (icon-only below 400 px). Signed in → avatar/initial
 * with a small menu (Your account, Saved trips, Sign out).
 * Tiny on purpose: no deps; no request at all for signed-out visitors (tp_auth hint cookie), and the
 * /api/me result is cached in sessionStorage. Sync code loads on demand only for signed-in users.
 *
 * Usage (Base.astro): <AccountButton client:idle lang={lang} strings={accountButtonStrings(lang)} />
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { AUTH_EVENT, cachedMe, getMe, initial, langHref, makeT, signOut, type Lang, type Me } from "../../lib/account";

export interface AccountButtonProps {
  lang: Lang;
  /** auth.button.* strings – see components/auth/strings.ts accountButtonStrings(). */
  strings: Record<string, string>;
}

export default function AccountButton({ lang, strings }: AccountButtonProps) {
  const t = makeT(strings);
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const [here, setHere] = useState(""); // set after hydration so server and client markup match
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMe(cachedMe());
    if (!/\/signin\/?$/.test(location.pathname)) setHere(location.pathname + location.search);
    let alive = true;
    getMe().then((r) => {
      if (!alive || r === "offline") return;
      setMe(r);
      if (r) import("../../lib/accountSync").then((m) => m.syncAll(lang)).catch(() => undefined);
    });
    const onAuth = (e: Event) => setMe((e as CustomEvent<Me | null>).detail);
    window.addEventListener(AUTH_EVENT, onAuth);
    return () => {
      alive = false;
      window.removeEventListener(AUTH_EVENT, onAuth);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  if (!me) {
    const signin = langHref("/signin", lang) + (here ? `?next=${encodeURIComponent(here)}` : "");
    return (
      <a
        href={signin}
        class="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold text-brand-dark hover:bg-orange-50 min-[400px]:px-3"
        aria-label={t("auth.button.signin")}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
        <span class="hidden min-[400px]:inline">{t("auth.button.signin")}</span>
      </a>
    );
  }

  const u = me.user;
  return (
    <div class="relative" ref={root}>
      <button
        type="button"
        class="grid size-11 place-items-center rounded-full"
        aria-label={t("auth.button.menu")}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {u.avatarUrl && imgOk ? (
          <img
            src={u.avatarUrl}
            alt=""
            width={32}
            height={32}
            referrerpolicy="no-referrer"
            class="size-8 rounded-full object-cover ring-2 ring-orange-200"
            onError={() => setImgOk(false)}
          />
        ) : (
          <span class="grid size-8 place-items-center rounded-full bg-brand text-sm font-bold text-white" aria-hidden="true">
            {initial(u)}
          </span>
        )}
      </button>
      {open && (
        <div class="absolute right-0 top-12 z-30 w-56 overflow-hidden rounded-2xl bg-white py-1 text-sm shadow-lg ring-1 ring-stone-200">
          <p class="truncate border-b border-stone-100 px-4 py-2 text-xs text-muted">{u.name || u.email || ""}</p>
          <a class="flex min-h-11 items-center px-4 hover:bg-orange-50" href={langHref("/account", lang)}>
            {t("auth.button.account")}
          </a>
          <a class="flex min-h-11 items-center px-4 hover:bg-orange-50" href={langHref("/saved", lang)}>
            {t("auth.button.saved")}
          </a>
          <button
            type="button"
            class="flex min-h-11 w-full items-center px-4 text-left hover:bg-orange-50"
            onClick={async () => {
              setOpen(false);
              await signOut();
              setMe(null);
            }}
          >
            {t("auth.button.signout")}
          </button>
        </div>
      )}
    </div>
  );
}
