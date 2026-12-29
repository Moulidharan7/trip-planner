/**
 * /vote/new island: turn the shortlist into a poll and share the link.
 * Optional trip context comes from the URL: ?from=<cityId>&days=<n>&month=<1-12>.
 * If PUBLIC_TURNSTILE_SITE_KEY is set at build time, a Turnstile check is shown (the API verifies it
 * only when TURNSTILE_SECRET is configured).
 */
import { useEffect, useRef, useState } from "preact/hooks";
import type { DataBundle, Destination } from "@kc/schema";
import { MONTHS, href, useT, type Lang } from "../../i18n";
import ShareBar from "../share/ShareBar";
import { createPoll, errorKey, loadBundle } from "./api";
import { MAX_SHORTLIST, getShortlist, getVoterName, savePoll, setShortlist, setVoterName } from "./store";

export interface NewPollProps {
  lang: Lang;
}

interface Trip {
  originId?: string;
  days?: number;
  month?: number;
}

const SITE_KEY: string | undefined = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY;

function readTrip(): Trip {
  const q = new URLSearchParams(location.search);
  const num = (k: string, min: number, max: number) => {
    const n = Number(q.get(k));
    return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
  };
  const from = q.get("from") ?? "";
  return {
    originId: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(from) ? from : undefined,
    days: num("days", 1, 30),
    month: num("month", 1, 12),
  };
}

export default function NewPoll({ lang }: NewPollProps) {
  const t = useT(lang);
  const [bundle, setBundle] = useState<DataBundle | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [trip, setTrip] = useState<Trip>({});
  const [title, setTitle] = useState(t("vote.new.titleDefault"));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: string; title: string; names: string[] } | null>(null);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const captchaEl = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIds(getShortlist());
    setName(getVoterName());
    setTrip(readTrip());
    loadBundle()
      .then(setBundle)
      .catch(() => setError(t("vote.error.generic")));
  }, []);

  useTurnstile(captchaEl, setCaptcha, !created);

  const byId = new Map<string, Destination>((bundle?.destinations ?? []).map((d) => [d.id, d]));
  const known = ids.filter((id) => byId.has(id) || !bundle);
  const placeName = (id: string) => byId.get(id)?.name ?? id;

  const update = (next: string[]) => {
    setIds(next);
    setShortlist(next);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    setError("");
    if (known.length < 2) return setError(t("vote.new.needTwo"));
    setBusy(true);
    const res = await createPoll({
      title: title.trim(),
      creatorName: name.trim(),
      options: known,
      ...trip,
      turnstileToken: captcha,
    });
    setBusy(false);
    if (!res.ok) {
      setError(t(errorKey(res.code)));
      // Turnstile tokens are single-use: get a fresh one for the next try.
      if (SITE_KEY && window.turnstile) {
        window.turnstile.reset();
        setCaptcha(undefined);
      }
      return;
    }
    savePoll(res.data.id, { adminToken: res.data.adminToken, title: title.trim(), createdAt: new Date().toISOString() });
    setVoterName(name.trim());
    setShortlist([]);
    setCreated({ id: res.data.id, title: title.trim(), names: known.map(placeName) });
  };

  if (created) {
    const path = href(`/vote?id=${created.id}`, lang);
    const url = `${location.origin}${path}`;
    const text = t("vote.share.text", {
      title: created.title,
      places: created.names.map((n) => `• ${n}`).join("\n"),
    });
    return (
      <section class="space-y-4" aria-live="polite">
        <h2 class="text-xl font-bold">{t("vote.new.created")}</h2>
        <p class="text-muted">{t("vote.new.createdHint")}</p>
        <p class="break-all rounded-lg border border-stone-200 bg-white p-3 text-sm">
          <a class="underline" href={path}>
            {url}
          </a>
        </p>
        <ShareBar lang={lang} title={created.title} text={text} url={url} />
        <div class="flex flex-wrap gap-3">
          <a
            href={path}
            class="inline-flex min-h-11 items-center rounded-full bg-brand-dark px-5 font-semibold text-white hover:bg-orange-800"
          >
            {t("vote.new.open")}
          </a>
          <a href={href("/", lang)} class="inline-flex min-h-11 items-center px-2 underline">
            {t("vote.new.another")}
          </a>
        </div>
      </section>
    );
  }

  const remaining = (bundle?.destinations ?? [])
    .filter((d) => !ids.includes(d.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const city = trip.originId ? bundle?.cities.find((c) => c.id === trip.originId) : undefined;
  const tripBits = [
    city?.name,
    trip.days ? t(trip.days === 1 ? "common.day" : "common.days", { n: trip.days }) : undefined,
    trip.month ? MONTHS[lang][trip.month - 1] : undefined,
  ].filter(Boolean);

  return (
    <form class="space-y-5" onSubmit={submit}>
      <fieldset class="space-y-2">
        <legend class="font-semibold">{t("vote.new.places", { n: known.length, max: MAX_SHORTLIST })}</legend>
        {!bundle && !error && <p class="text-sm text-muted">{t("vote.new.loading")}</p>}
        <ul class="space-y-2">
          {known.map((id) => (
            <li key={id} class="flex items-center gap-3 rounded-lg border border-stone-200 bg-white p-2 pl-3">
              <span class="flex-1 font-medium">{placeName(id)}</span>
              <button
                type="button"
                class="inline-flex size-11 items-center justify-center rounded-full text-xl text-muted hover:bg-stone-100"
                aria-label={t("vote.new.remove", { name: placeName(id) })}
                onClick={() => update(ids.filter((x) => x !== id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        {bundle && known.length < MAX_SHORTLIST && (
          <label class="block">
            <span class="mb-1 block text-sm text-muted">{t("vote.new.addPlace")}</span>
            <select
              class="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3"
              value=""
              onChange={(e) => {
                const v = (e.target as HTMLSelectElement).value;
                if (v) update([...ids, v]);
              }}
            >
              <option value="">{t("vote.new.addPlaceOption")}</option>
              {remaining.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {bundle && known.length < 2 && <p class="text-sm text-brand-dark">{t("vote.new.needTwo")}</p>}
      </fieldset>

      {tripBits.length > 0 && <p class="text-sm text-muted">{t("vote.new.trip", { details: tripBits.join(" · ") })}</p>}

      <label class="block">
        <span class="mb-1 block font-semibold">{t("vote.new.title")}</span>
        <input
          class="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3"
          required
          maxLength={80}
          value={title}
          onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
        />
      </label>
      <label class="block">
        <span class="mb-1 block font-semibold">{t("vote.new.yourName")}</span>
        <input
          class="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3"
          required
          maxLength={40}
          autoComplete="given-name"
          placeholder={t("vote.new.namePlaceholder")}
          value={name}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
      </label>

      {SITE_KEY && <div ref={captchaEl} />}

      {error && (
        <p role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || known.length < 2 || (!!SITE_KEY && !captcha)}
        class="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-brand-dark px-6 font-semibold text-white hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? t("vote.new.creating") : `🗳️ ${t("vote.new.create")}`}
      </button>
      <p class="text-xs text-muted">{t("vote.new.privacy")}</p>
    </form>
  );
}

/* Turnstile (optional): loads Cloudflare's script only when a site key is configured. */
interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id?: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

function useTurnstile(el: { current: HTMLDivElement | null }, onToken: (t: string | undefined) => void, active: boolean) {
  useEffect(() => {
    if (!SITE_KEY || !active) return;
    let widget: string | undefined;
    let cancelled = false;
    const render = () => {
      if (cancelled || !el.current || !window.turnstile) return;
      widget = window.turnstile.render(el.current, {
        sitekey: SITE_KEY,
        callback: (token: string) => onToken(token),
        "expired-callback": () => onToken(undefined),
      });
    };
    if (window.turnstile) render();
    else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = render;
      document.head.appendChild(s);
    }
    return () => {
      cancelled = true;
      if (widget && window.turnstile) window.turnstile.remove(widget);
    };
  }, [active]);
}
