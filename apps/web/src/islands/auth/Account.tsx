/**
 * /account: profile, sign-in methods (Google / email / passkeys – add or remove), synced saved trips,
 * "My polls", sign out and delete account (confirm dialog). Works from the cached /api/me when offline.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import {
  API_URL,
  announce,
  api,
  cachedMe,
  clearMeCache,
  getMe,
  initial,
  langHref,
  makeT,
  signOut,
  type AuthConfig,
  type Lang,
  type Me,
} from "../../lib/account";
import { listSaved } from "../../lib/saved";
import { registerPasskey } from "./passkey";

export interface AccountProps {
  lang: Lang;
  strings: Record<string, string>;
}

interface Poll {
  id: string;
  title: string;
  voters: number;
  createdAt: string;
  expiresAt: string;
}

export default function Account({ lang, strings }: AccountProps) {
  const t = makeT(strings);
  const [state, setState] = useState<"loading" | "out" | "in" | "deleted">("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(false);
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [savedCount, setSavedCount] = useState(0);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-IN" : `${lang}-IN`, { day: "numeric", month: "short", year: "numeric" });
  const err = (code: string) =>
    t(strings[`auth.error.${code}`] ? `auth.error.${code}` : "auth.error.generic");

  async function load() {
    const r = await getMe(true);
    if (r === "offline") {
      const c = cachedMe();
      setOffline(true);
      if (c) {
        setMe(c);
        setState("in");
      } else setState("out");
      return;
    }
    if (!r) return setState("out");
    setMe(r);
    setState("in");
    announce(r);
    const sync = await import("../../lib/accountSync");
    await sync.syncAll(lang, true).catch(() => undefined);
    setSavedCount(listSaved().length);
    const [p, cfg] = await Promise.all([api<{ polls: Poll[] }>("/api/me/polls"), api<AuthConfig>("/api/auth/config")]);
    setPolls(p.ok ? p.data.polls : []);
    if (cfg.ok) setConfig(cfg.data);
  }

  useEffect(() => {
    setSavedCount(listSaved().length);
    const c = cachedMe();
    if (c) {
      setMe(c);
      setState("in");
    }
    void load();
    const onSaved = () => setSavedCount(listSaved().length);
    window.addEventListener("kc:saved", onSaved);
    return () => window.removeEventListener("kc:saved", onSaved);
  }, []);

  async function addPasskey() {
    setMsg(null);
    setBusy(true);
    const r = await registerPasskey();
    setBusy(false);
    if (r.ok) {
      setMsg({ kind: "ok", text: t("auth.account.passkeyAddedOk") });
      clearMeCache();
      const fresh = await getMe(true);
      if (fresh && fresh !== "offline") setMe(fresh);
    } else if (r.code !== "aborted") setMsg({ kind: "error", text: err(r.code) });
  }

  async function removePasskey(id: string) {
    setMsg(null);
    const r = await api(`/api/me/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) return setMsg({ kind: "error", text: err(r.code) });
    const fresh = await getMe(true);
    if (fresh && fresh !== "offline") setMe(fresh);
  }

  async function deleteAccount() {
    setBusy(true);
    const r = await api("/api/me", { method: "DELETE" });
    setBusy(false);
    dialog.current?.close();
    if (!r.ok) return setMsg({ kind: "error", text: err(r.code) });
    clearMeCache();
    try {
      localStorage.removeItem("kc.savedRemoved");
    } catch {
      /* ignore */
    }
    announce(null);
    setState("deleted");
  }

  const section = "rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 sm:p-5";
  const pill = "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold";

  if (state === "loading") {
    return (
      <div class="space-y-4" aria-busy="true">
        <p class="sr-only" role="status">
          {t("auth.account.loading")}
        </p>
        {[0, 1, 2].map((i) => (
          <div key={i} class="h-28 animate-pulse rounded-2xl bg-stone-100" aria-hidden="true" />
        ))}
      </div>
    );
  }

  if (state === "deleted") {
    return (
      <div class={section} role="status">
        <p class="font-semibold">{t("auth.account.deleted")}</p>
        <a href={langHref("/", lang)} class={`${pill} mt-4 bg-brand text-white hover:bg-brand-dark`}>
          {t("auth.feedback.back")}
        </a>
      </div>
    );
  }

  if (state === "out" || !me) {
    return (
      <div class={`${section} text-center`}>
        {offline && <p class="mb-3 text-sm text-muted">{t("auth.account.offline")}</p>}
        <h2 class="text-lg font-bold">{t("auth.account.signedOut")}</h2>
        <p class="mt-1 text-sm text-muted">{t("auth.account.signedOutBody")}</p>
        <a href={`${langHref("/signin", lang)}?next=${encodeURIComponent(langHref("/account", lang))}`} class={`${pill} mt-4 bg-brand px-6 text-white hover:bg-brand-dark`}>
          {t("auth.account.signinCta")}
        </a>
      </div>
    );
  }

  const u = me.user;
  const googleConnect = `${API_URL}/api/auth/google/start?${new URLSearchParams({ next: langHref("/account", lang), lang })}`;
  return (
    <div class="space-y-4">
      {offline && <p class="rounded-xl bg-amber-50 px-3 py-2 text-sm ring-1 ring-amber-200">{t("auth.account.offline")}</p>}
      {msg && (
        <p
          role={msg.kind === "error" ? "alert" : "status"}
          class={`rounded-xl px-3 py-2 text-sm ring-1 ${msg.kind === "error" ? "bg-red-50 text-red-800 ring-red-200" : "bg-green-50 text-green-900 ring-green-200"}`}
        >
          {msg.text}
        </p>
      )}

      <section class={`${section} flex items-center gap-4`} aria-label={t("auth.account.title")}>
        {u.avatarUrl ? (
          <img src={u.avatarUrl} alt="" width={64} height={64} referrerpolicy="no-referrer" class="size-16 shrink-0 rounded-full object-cover ring-4 ring-orange-100" />
        ) : (
          <span class="grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-orange-400 to-brand text-2xl font-bold text-white" aria-hidden="true">
            {initial(u)}
          </span>
        )}
        <div class="min-w-0">
          <p class="truncate text-lg font-bold">{u.name || t("auth.account.noName")}</p>
          {u.email && <p class="truncate text-sm text-muted">{u.email}</p>}
          <p class="text-xs text-muted">{t("auth.account.member", { date: date(u.createdAt) })}</p>
        </div>
      </section>

      <section class={section} aria-labelledby="acc-methods">
        <h2 id="acc-methods" class="font-bold">
          {t("auth.account.methods")}
        </h2>
        <ul class="mt-3 divide-y divide-stone-100">
          <li class="flex min-h-12 items-center justify-between gap-3 py-2">
            <span>{t("auth.account.google")}</span>
            {me.methods.google ? (
              <span class="text-sm font-semibold text-leaf">✓ {t("auth.account.connected")}</span>
            ) : config?.google ? (
              <a href={googleConnect} class={`${pill} ring-1 ring-stone-300 hover:bg-stone-50`}>
                {t("auth.account.connectGoogle")}
              </a>
            ) : (
              <span class="text-sm text-muted">{t("auth.account.notConnected")}</span>
            )}
          </li>
          <li class="flex min-h-12 items-center justify-between gap-3 py-2">
            <span>{t("auth.account.email")}</span>
            <span class={`text-sm ${me.methods.email ? "font-semibold text-leaf" : "text-muted"}`}>
              {me.methods.email ? `✓ ${t("auth.account.connected")}` : t("auth.account.notConnected")}
            </span>
          </li>
          <li class="py-2">
            <p>{t("auth.account.passkeys")}</p>
            {me.passkeys.length === 0 ? (
              <p class="mt-1 text-sm text-muted">{t("auth.account.noPasskeys")}</p>
            ) : (
              <ul class="mt-1 space-y-1">
                {me.passkeys.map((p) => (
                  <li key={p.id} class="flex min-h-11 items-center justify-between gap-3 text-sm">
                    <span class="text-muted">
                      🔑 {t("auth.account.passkeyAdded", { date: date(p.createdAt) })}
                      {p.lastUsedAt ? ` · ${t("auth.account.passkeyUsed", { date: date(p.lastUsedAt) })}` : ""}
                    </span>
                    <button
                      type="button"
                      class={`${pill} px-3 text-red-700 hover:bg-red-50`}
                      aria-label={t("auth.account.removePasskey", { date: date(p.createdAt) })}
                      onClick={() => removePasskey(p.id)}
                    >
                      {t("auth.account.remove")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" class={`${pill} mt-2 bg-ink text-white hover:bg-stone-800`} disabled={busy} onClick={addPasskey}>
              {t("auth.account.addPasskey")}
            </button>
          </li>
        </ul>
      </section>

      <section class={section} aria-labelledby="acc-saved">
        <h2 id="acc-saved" class="font-bold">
          {t("auth.account.saved")}
        </h2>
        <p class="mt-1 text-sm text-muted">{t("auth.account.savedCount", { n: savedCount })}</p>
        <a href={langHref("/saved", lang)} class={`${pill} mt-3 ring-1 ring-stone-300 hover:bg-stone-50`}>
          {t("auth.account.openSaved")}
        </a>
      </section>

      <section class={section} aria-labelledby="acc-polls">
        <h2 id="acc-polls" class="font-bold">
          {t("auth.account.polls")}
        </h2>
        {polls === null ? (
          <div class="mt-3 h-12 animate-pulse rounded-xl bg-stone-100" aria-hidden="true" />
        ) : polls.length === 0 ? (
          <>
            <p class="mt-1 text-sm text-muted">{t("auth.account.pollsEmpty")}</p>
            <a href={langHref("/vote/new", lang)} class={`${pill} mt-3 ring-1 ring-stone-300 hover:bg-stone-50`}>
              {t("auth.account.newPoll")}
            </a>
          </>
        ) : (
          <ul class="mt-2 divide-y divide-stone-100">
            {polls.map((p) => (
              <li key={p.id}>
                <a href={`${langHref("/vote", lang)}?id=${encodeURIComponent(p.id)}`} class="block py-3 hover:text-brand-dark">
                  <span class="block font-semibold">{p.title}</span>
                  <span class="text-xs text-muted">
                    {t("auth.account.pollVotes", { n: p.voters })} · {t("auth.account.pollExpires", { date: date(p.expiresAt) })}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div class="flex flex-wrap gap-3">
        <button
          type="button"
          class={`${pill} bg-white px-6 ring-1 ring-stone-300 hover:bg-stone-50`}
          onClick={async () => {
            await signOut();
            location.assign(langHref("/", lang));
          }}
        >
          {t("auth.account.signout")}
        </button>
        <a href={langHref("/privacy", lang)} class={`${pill} text-muted underline`}>
          {t("auth.account.privacy")}
        </a>
      </div>

      <section class="rounded-2xl p-4 ring-1 ring-red-200 sm:p-5" aria-labelledby="acc-danger">
        <h2 id="acc-danger" class="font-bold text-red-800">
          {t("auth.account.danger")}
        </h2>
        <p class="mt-1 text-sm text-muted">{t("auth.account.deleteBody")}</p>
        <button type="button" class={`${pill} mt-3 bg-red-700 text-white hover:bg-red-800`} onClick={() => dialog.current?.showModal()}>
          {t("auth.account.delete")}
        </button>
      </section>

      <dialog
        ref={dialog}
        aria-labelledby="del-title"
        class="m-auto w-[min(92vw,28rem)] rounded-2xl p-0 shadow-2xl backdrop:bg-ink/50"
      >
        <div class="p-5">
          <h2 id="del-title" class="text-lg font-bold">
            {t("auth.account.deleteTitle")}
          </h2>
          <p class="mt-2 text-sm">{t("auth.account.deleteBody")}</p>
          <div class="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" class={`${pill} ring-1 ring-stone-300 hover:bg-stone-50`} onClick={() => dialog.current?.close()}>
              {t("auth.account.cancel")}
            </button>
            <button type="button" class={`${pill} bg-red-700 text-white hover:bg-red-800`} disabled={busy} onClick={deleteAccount}>
              {t("auth.account.deleteConfirm")}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
