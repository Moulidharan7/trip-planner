/**
 * /vote?id=… island: vote 👍/👎 per place, see live results and share the winner.
 * Refreshes on focus and every 30 s while visible, for at most 10 minutes (then a manual button).
 * If the API is unreachable it says so – nothing else on the site depends on it.
 */
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { DataBundle } from "@kc/schema";
import { MONTHS, href, useT, type Lang } from "../../i18n";
import ShareBar from "../share/ShareBar";
import { POLL_ID_RE, deletePoll, errorKey, getPoll, loadBundle, sendVote, type PollView } from "./api";
import { forgetPoll, getSavedPoll, getVoterName, setVoterName } from "./store";

export interface VotePollProps {
  lang: Lang;
}

const REFRESH_MS = 30_000;
const AUTO_REFRESH_FOR_MS = 10 * 60_000;

type Load =
  | { state: "loading" }
  | { state: "noId" }
  | { state: "error"; key: string }
  | { state: "deleted" }
  | { state: "ready"; data: PollView; at: number };

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export default function VotePoll({ lang }: VotePollProps) {
  const t = useT(lang);
  const [id, setId] = useState("");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [bundle, setBundle] = useState<DataBundle | null>(null);
  const [paused, setPaused] = useState(false);

  // ballot
  const [votes, setVotes] = useState<Record<string, 1 | -1>>({});
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const touched = useRef(false);
  const prefilledFor = useRef("");

  const refresh = useCallback(
    async (pollId: string) => {
      const res = await getPoll(pollId);
      if (res.ok) setLoad({ state: "ready", data: res.data, at: Date.now() });
      else
        setLoad((prev) =>
          // keep showing stale results on a temporary network error during auto-refresh
          prev.state === "ready" && res.code === "network" ? prev : { state: "error", key: errorKey(res.code) },
        );
    },
    [],
  );

  // initial load
  useEffect(() => {
    const pollId = new URLSearchParams(location.search).get("id") ?? "";
    if (!POLL_ID_RE.test(pollId)) {
      setLoad({ state: "noId" });
      return;
    }
    setId(pollId);
    setName(getVoterName());
    void refresh(pollId);
    loadBundle()
      .then(setBundle)
      .catch(() => undefined); // names fall back to ids
  }, []);

  // auto-refresh: on focus/visible, and every 30 s while visible, for 10 minutes
  useEffect(() => {
    if (!id || paused) return;
    const started = Date.now();
    const expired = () => Date.now() - started > AUTO_REFRESH_FOR_MS;
    const tick = () => {
      if (expired()) {
        setPaused(true);
        clearInterval(timer);
        return;
      }
      if (document.visibilityState === "visible") void refresh(id);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && !expired()) void refresh(id);
    };
    const timer = setInterval(tick, REFRESH_MS);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, paused]);

  // prefill my earlier ballot (same name on this device) once, unless I already started editing
  useEffect(() => {
    if (load.state !== "ready" || touched.current || !name) return;
    const mine = load.data.voters.find((v) => key(v.name) === key(name));
    if (!mine || prefilledFor.current === key(name)) return;
    prefilledFor.current = key(name);
    setVotes(mine.votes);
    setNote(mine.note ?? "");
  }, [load, name]);

  if (load.state === "loading") return <p class="text-muted">{t("vote.page.loading")}</p>;
  if (load.state === "noId" || load.state === "deleted" || load.state === "error") {
    const text =
      load.state === "noId" ? t("vote.page.noId") : load.state === "deleted" ? t("vote.page.deleted") : t(load.key);
    return (
      <div class="space-y-4">
        <p role="alert" class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
          {text}
        </p>
        <div class="flex flex-wrap gap-3">
          {load.state === "error" && load.key === "vote.error.network" && (
            <button
              type="button"
              class="inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-5"
              onClick={() => {
                setLoad({ state: "loading" });
                void refresh(id);
              }}
            >
              {t("vote.page.refresh")}
            </button>
          )}
          <a href={href("/vote/new", lang)} class="inline-flex min-h-11 items-center px-2 underline">
            {t("vote.page.start")}
          </a>
        </div>
      </div>
    );
  }

  const { data } = load;
  const { poll, tallies, winner, voters } = data;
  const dest = (did: string) => bundle?.destinations.find((d) => d.id === did);
  const placeName = (did: string) => dest(did)?.name ?? did;
  const daysLeft = Math.max(0, Math.ceil((Date.parse(poll.expiresAt) - Date.now()) / 86_400_000));
  const city = poll.originId ? bundle?.cities.find((c) => c.id === poll.originId) : undefined;
  const tripBits = [
    city?.name,
    poll.days ? t(poll.days === 1 ? "common.day" : "common.days", { n: poll.days }) : undefined,
    poll.month ? MONTHS[lang][poll.month - 1] : undefined,
  ].filter(Boolean);
  const destQuery = new URLSearchParams();
  if (poll.originId) destQuery.set("from", poll.originId);
  if (poll.days) destQuery.set("days", String(poll.days));
  if (poll.month) destQuery.set("month", String(poll.month));
  const destHref = (did: string) => href(`/d/${did}`, lang) + (destQuery.toString() ? `?${destQuery}` : "");

  const ranked = [...poll.options].sort((a, b) => {
    const x = tallies[a] ?? { up: 0, down: 0 };
    const y = tallies[b] ?? { up: 0, down: 0 };
    return y.up - y.down - (x.up - x.down) || y.up - x.up || x.down - y.down;
  });
  const isMine = voters.some((v) => key(v.name) === key(name));
  const admin = getSavedPoll(poll.id);
  const url = `${location.origin}${href(`/vote?id=${poll.id}`, lang)}`;

  const setVote = (did: string, v: 1 | -1) => {
    touched.current = true;
    setMsg(null);
    setVotes((prev) => {
      const next = { ...prev };
      if (next[did] === v) delete next[did];
      else next[did] = v;
      return next;
    });
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (Object.keys(votes).length === 0) return setMsg({ ok: false, text: t("vote.page.pickOne") });
    setBusy(true);
    setMsg(null);
    const res = await sendVote(poll.id, { voterName: name.trim(), votes, note: note.trim() || undefined });
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: t(errorKey(res.code)) });
    setVoterName(name.trim());
    touched.current = false;
    prefilledFor.current = key(name);
    setLoad({ state: "ready", data: res.data, at: Date.now() });
    setMsg({ ok: true, text: t("vote.page.saved") });
  };

  const remove = async () => {
    if (!admin || !confirm(t("vote.page.deleteConfirm"))) return;
    const res = await deletePoll(poll.id, admin.adminToken);
    if (res.ok || res.code === "not_found") {
      forgetPoll(poll.id);
      setLoad({ state: "deleted" });
    } else setMsg({ ok: false, text: t(errorKey(res.code)) });
  };

  const total = Math.max(1, voters.length);
  const winnerDest = winner ? dest(winner) : undefined;
  const winnerUp = winner ? (tallies[winner]?.up ?? 0) : 0;

  return (
    <div class="space-y-8">
      <header class="space-y-1">
        <h1 class="text-2xl font-bold">{poll.title}</h1>
        <p class="text-sm text-muted">
          {[t("vote.page.by", { name: poll.creatorName }), ...tripBits, t("vote.page.closes", { n: daysLeft })].join(" · ")}
        </p>
      </header>

      {/* ---------------- ballot ---------------- */}
      <form class="space-y-4" onSubmit={submit}>
        <h2 class="text-lg font-semibold">{t("vote.page.yourVote")}</h2>
        <ul class="space-y-2">
          {poll.options.map((did) => {
            const d = dest(did);
            const v = votes[did];
            return (
              <li key={did} class="flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-2">
                {d?.photo ? (
                  <img src={d.photo.url} alt="" loading="lazy" class="size-14 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span class="size-14 shrink-0 rounded-lg bg-stone-100" aria-hidden="true" />
                )}
                <div class="min-w-0 flex-1">
                  <p class="truncate font-medium">{placeName(did)}</p>
                  <a class="text-xs text-sky underline" href={destHref(did)}>
                    {t("vote.page.see")}
                  </a>
                </div>
                <div class="flex gap-1" role="group" aria-label={placeName(did)}>
                  <button
                    type="button"
                    aria-pressed={v === 1}
                    aria-label={t("vote.page.upAria", { name: placeName(did) })}
                    title={t("vote.page.up")}
                    onClick={() => setVote(did, 1)}
                    class={`size-12 rounded-full border text-xl ${v === 1 ? "border-leaf bg-green-100" : "border-stone-300 bg-white"}`}
                  >
                    👍
                  </button>
                  <button
                    type="button"
                    aria-pressed={v === -1}
                    aria-label={t("vote.page.downAria", { name: placeName(did) })}
                    title={t("vote.page.down")}
                    onClick={() => setVote(did, -1)}
                    class={`size-12 rounded-full border text-xl ${v === -1 ? "border-red-400 bg-red-100" : "border-stone-300 bg-white"}`}
                  >
                    👎
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <label class="block">
          <span class="mb-1 block font-semibold">{t("vote.page.name")}</span>
          <input
            class="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3"
            required
            maxLength={40}
            autoComplete="given-name"
            value={name}
            onInput={(e) => {
              setName((e.target as HTMLInputElement).value);
              setMsg(null);
            }}
          />
        </label>
        <label class="block">
          <span class="mb-1 block font-semibold">{t("vote.page.note")}</span>
          <textarea
            class="min-h-20 w-full rounded-lg border border-stone-300 bg-white p-3"
            maxLength={200}
            rows={2}
            placeholder={t("vote.page.notePlaceholder")}
            value={note}
            onInput={(e) => {
              touched.current = true;
              setNote((e.target as HTMLTextAreaElement).value);
            }}
          />
        </label>
        <p class="text-xs text-muted">{t("vote.page.sameName")}</p>
        {msg && (
          <p
            role={msg.ok ? "status" : "alert"}
            class={`rounded-lg border p-3 text-sm ${msg.ok ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`}
          >
            {msg.text}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          class="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-brand-dark px-6 font-semibold text-white hover:bg-orange-800 disabled:opacity-50"
        >
          {busy ? t("vote.page.saving") : isMine ? t("vote.page.update") : t("vote.page.submit")}
        </button>
      </form>

      {/* ---------------- results ---------------- */}
      <section class="space-y-3" aria-labelledby="vote-results">
        <div class="flex items-center gap-2">
          <h2 id="vote-results" class="text-lg font-semibold">
            {t("vote.page.results")}
          </h2>
          <button
            type="button"
            class="ml-auto inline-flex min-h-11 items-center rounded-full px-3 text-sm underline"
            onClick={() => {
              setPaused(false);
              void refresh(poll.id);
            }}
          >
            ↻ {t("vote.page.refresh")}
          </button>
        </div>
        <p class="text-xs text-muted" aria-live="polite">
          {t("vote.page.updated", { time: new Date(load.at).toLocaleTimeString(locale(lang), { hour: "numeric", minute: "2-digit" }) })}
          {paused ? ` · ${t("vote.page.paused")}` : ""}
        </p>
        {voters.length === 0 ? (
          <p class="text-muted">{t("vote.page.noVotes")}</p>
        ) : !winner ? (
          <p class="text-muted">{t("vote.page.tie")}</p>
        ) : null}
        <ol class="space-y-2">
          {ranked.map((did) => {
            const r = tallies[did] ?? { up: 0, down: 0 };
            const win = did === winner;
            return (
              <li
                key={did}
                class={`rounded-xl border p-3 ${win ? "border-2 border-brand bg-orange-50" : "border-stone-200 bg-white"}`}
              >
                <div class="flex items-baseline gap-2">
                  <span class="font-medium">
                    {win ? "🏆 " : ""}
                    {placeName(did)}
                  </span>
                  {win && <span class="text-xs font-semibold text-brand-dark">{t("vote.page.winner")}</span>}
                  <span class="ml-auto text-sm tabular-nums">{t("vote.page.votes", { up: r.up, down: r.down })}</span>
                </div>
                <div class="mt-2 flex h-2.5 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
                  <span class="bg-leaf" style={{ width: `${(r.up / total) * 100}%` }} />
                  <span class="ml-auto bg-red-400" style={{ width: `${(r.down / total) * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ol>

        {voters.length > 0 && (
          <details class="rounded-xl border border-stone-200 bg-white p-3" open={voters.length <= 6}>
            <summary class="min-h-11 cursor-pointer py-2 font-medium">
              {t("vote.page.voters", { n: voters.length, max: data.maxVoters })}
            </summary>
            <ul class="divide-y divide-stone-100">
              {voters.map((v) => (
                <li key={v.name} class="py-2 text-sm">
                  <span class="font-medium">{v.name}</span>
                  <span class="text-muted"> · {ago(v.time, lang)}</span>
                  {v.note && <p class="mt-0.5 text-muted">“{v.note}”</p>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* ---------------- share ---------------- */}
      {winner && (
        <section class="space-y-2">
          <h2 class="text-lg font-semibold">{t("vote.page.shareWinner")}</h2>
          <ShareBar
            lang={lang}
            title={poll.title}
            text={t("vote.share.winnerText", {
              name: placeName(winner),
              title: poll.title,
              up: winnerUp,
              voters: voters.length,
            })}
            url={url}
            card={{
              title: t("vote.share.winnerTitle", { name: placeName(winner) }),
              subtitle: t("vote.share.winnerSubtitle", { up: winnerUp }),
              badge: t("vote.share.winnerBadge"),
              photoUrl: winnerDest?.photo?.url,
            }}
          />
        </section>
      )}
      <section class="space-y-2">
        <h2 class="text-lg font-semibold">{t("vote.page.invite")}</h2>
        <ShareBar
          lang={lang}
          title={poll.title}
          text={t("vote.share.text", {
            title: poll.title,
            places: poll.options.map((o) => `• ${placeName(o)}`).join("\n"),
          })}
          url={url}
        />
      </section>

      {admin && (
        <button type="button" class="min-h-11 text-sm text-red-700 underline" onClick={remove}>
          {t("vote.page.delete")}
        </button>
      )}
    </div>
  );
}

const locale = (lang: Lang) => `${lang}-IN`;

/** "5 minutes ago" in the page language. */
function ago(iso: string, lang: Lang): string {
  const sec = Math.round((Date.parse(iso) - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: "auto" });
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(sec, "second");
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
  return rtf.format(Math.round(sec / 86400), "day");
}
