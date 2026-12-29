/**
 * Compare island: /compare?ids=coorg,ooty&<query params>. Loads the bundle, scores each place for the query
 * with the engine (explain, so even excluded places show why) and renders a side-by-side table that works at
 * 360 px (horizontal scroll inside the table, sticky first column). Without a start city it asks for one.
 */
import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact";
import { explain } from "@kc/engine";
import type { City, DataBundle, Destination, Query, Result } from "@kc/schema";
import {
  langHref,
  makeT,
  MODE_EMOJI,
  msgText,
  originName,
  originText,
  querySummary,
  STATE_NAMES,
  thumbUrl,
  travelLine,
  type Dict,
  type Lang,
  type Tr,
} from "../../lib/format";
import { applyOrigin, loadBundle, readQuery, rememberOrigin, withRememberedOrigin, writeQuery, type OriginPlace } from "../../lib/query";
import { monthRanges } from "../../lib/seo";
import { getShortlist, MAX_SHORTLIST, setShortlist, useShortlist } from "../../components/vote/store";
import CityPicker from "../../components/ui/CityPicker";
import ShareBar from "../../components/share/ShareBar";
import { cleanIds, compareSearch, setCompare } from "./store";
import { bestIndexes, crowdIn, festivalsIn, fmtFestRange, groupFit, seasonIn } from "./util";

export interface CompareProps {
  lang: Lang;
  strings: Dict;
  cities: City[];
}

type Col = { d: Destination; r: Result };
type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "none" }
  | { kind: "nocity"; query: Query; place?: OriginPlace; ids: string[]; names: string[] }
  | { kind: "ready"; data: DataBundle; query: Query; place?: OriginPlace; cols: Col[] };

export default function Compare({ lang, strings, cities }: CompareProps) {
  const t = makeT(strings);
  const [state, setState] = useState<State>({ kind: "loading" });

  function load() {
    setState({ kind: "loading" });
    loadBundle()
      .then((data) => {
        const params = new URLSearchParams(location.search);
        const ids = cleanIds(params.get("ids"), new Set(data.destinations.map((d) => d.id)));
        if (!ids.length) return setState({ kind: "none" });
        const cityIds = data.cities.map((c) => c.id);
        const { query, hasCity, place } = withRememberedOrigin(readQuery(params, cityIds), cityIds);
        const byId = new Map(data.destinations.map((d) => [d.id, d]));
        if (!hasCity) return setState({ kind: "nocity", query, place, ids, names: ids.map((id) => byId.get(id)!.name) });
        const cols = ids.flatMap((id) => {
          const r = explain(query, data, id);
          return r ? [{ d: byId.get(id)!, r }] : [];
        });
        setCompare(ids); // keep the results-page selection in sync with what is compared
        setState({ kind: "ready", data, query, place, cols });
      })
      .catch(() => setState({ kind: "error" }));
  }
  useEffect(load, []);

  if (state.kind === "loading")
    return (
      <p role="status" class="py-10 text-center text-muted">
        {t("compare.loading")}
      </p>
    );
  if (state.kind === "error")
    return (
      <div class="py-10 text-center">
        <p>{t("compare.error")}</p>
        <button type="button" class="btn btn-primary mt-3" onClick={load}>
          {t("compare.retry")}
        </button>
      </div>
    );
  if (state.kind === "none")
    return (
      <div class="card mt-4 p-5 text-center">
        <p>{t("compare.none")}</p>
        <a href={langHref("/results", lang)} class="btn btn-primary mt-3">
          {t("compare.toResults")}
        </a>
      </div>
    );
  if (state.kind === "nocity") return <CityForm t={t} cities={cities} {...state} />;
  return <Table t={t} lang={lang} strings={strings} cities={cities} {...state} />;
}

function CityForm(props: { t: Tr; cities: City[]; query: Query; place?: OriginPlace; ids: string[]; names: string[] }) {
  const { t, cities, ids, names } = props;
  const [q, setQ] = useState<Query>(props.query);
  const [place, setPlace] = useState<OriginPlace | null>(props.place ?? null);
  const [error, setError] = useState("");
  return (
    <form
      class="card mt-4 space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!q.originId) return setError(t("finder.needCity"));
        rememberOrigin(q.originId, place);
        location.search = compareSearch(ids, writeQuery(q, undefined, place));
      }}
    >
      <p class="text-sm font-semibold text-brand-dark">⇄ {names.join(" · ")}</p>
      <div>
        <h2 class="text-lg font-bold">{t("compare.needCity.title")}</h2>
        <p class="text-sm text-muted">{t("compare.needCity.body")}</p>
      </div>
      <CityPicker
        t={t}
        id="compare-city"
        label={t("compare.needCity.city")}
        cities={cities}
        value={q.originId}
        place={place}
        error={error}
        onChange={(id, start) => {
          setQ(applyOrigin(q, id, start));
          setPlace(start);
          setError("");
        }}
      />
      <button type="submit" class="btn btn-primary w-full">
        {t("compare.needCity.submit")}
      </button>
    </form>
  );
}

function Table(props: { t: Tr; lang: Lang; strings: Dict; cities: City[]; data: DataBundle; query: Query; place?: OriginPlace; cols: Col[] }) {
  const { t, lang, strings, cities, data, query, place, cols } = props;
  const city = cities.find((c) => c.id === query.originId) ?? data.cities.find((c) => c.id === query.originId)!;
  const from = originName(city.name, place);
  const summary = querySummary(t, query, originText(t, city.name, place));
  const qs = writeQuery(query, undefined, place);
  const month = t(`month.${query.month}`);
  const monthNames = Array.from({ length: 12 }, (_, i) => t(`month.${i + 1}`));
  const ids = cols.map((c) => c.d.id);

  const bestMatch = bestIndexes(cols.map((c) => (c.r.excluded ? undefined : c.r.score)), true);
  const bestTravel = bestIndexes(cols.map((c) => c.r.travel.hours), false);
  const bestFit = bestIndexes(cols.map((c) => groupFit(c.d, query)), true);

  const row = (label: string, cell: (c: Col, i: number) => JSX.Element | string, best: number[] = []) => (
    <tr>
      <th scope="row" class="sticky left-0 z-10 w-24 min-w-24 border-b border-line bg-stone-50 p-2 text-left align-top text-xs font-semibold text-muted">
        {label}
      </th>
      {cols.map((c, i) => (
        <td class={`min-w-38 border-b border-line p-2 align-top text-sm ${best.includes(i) ? "bg-brand-50" : ""}`}>
          {cell(c, i)}
          {best.includes(i) && <span class="mt-1 block text-[0.7rem] font-bold uppercase tracking-wide text-brand">★ {t("compare.best")}</span>}
        </td>
      ))}
    </tr>
  );

  const shareText = [
    `*${t("compare.share.title", { names: cols.map((c) => c.d.name).join(" vs ") })}*`,
    t("compare.share.from", { summary }),
    "",
    ...cols.map(
      (c) =>
        `• *${c.d.name}* – ${c.r.excluded ? t("compare.notSuggested") : t("results.match", { n: c.r.score })} · ${travelLine(t, c.r)}`,
    ),
  ].join("\n");

  return (
    <div>
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-sm text-muted">{summary}</p>
        <a href={`${langHref("/results", lang)}?${qs}`} class="btn btn-ghost ml-auto text-sm">
          ← {t("compare.toResults")}
        </a>
      </div>
      {cols.length < 2 && <p class="mt-3 rounded-xl bg-accent-50 p-3 text-sm text-accent-ink">{t("compare.oneMore")}</p>}
      {cols.length > 1 && <p class="mt-3 text-xs text-muted sm:hidden">↔ {t("compare.scrollHint")}</p>}

      <div class="card mt-2 overflow-x-auto overscroll-x-contain" tabIndex={0} aria-label={t("compare.title")}>
        <table class="w-full text-left">
          <thead>
            <tr>
              <td class="sticky left-0 z-10 w-24 min-w-24 border-b border-line bg-stone-50 p-2" />
              {cols.map(({ d }) => (
                <th scope="col" class="min-w-38 border-b border-line p-2 align-top">
                  <a href={`${langHref(`/d/${d.id}`, lang)}?${qs}`} class="group block">
                    {d.photo ? (
                      <img
                        src={thumbUrl(d.photo.url, 330)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        width="160"
                        height="100"
                        class="aspect-[16/10] w-full rounded-xl bg-stone-200 object-cover"
                      />
                    ) : (
                      <div class="grid aspect-[16/10] w-full place-items-center rounded-xl bg-orange-50 text-3xl">🏞️</div>
                    )}
                    <span class="mt-1.5 block font-bold leading-tight [overflow-wrap:anywhere] group-hover:underline">{d.name}</span>
                    <span class="block text-xs font-normal text-muted">{STATE_NAMES[d.state] ?? d.state}</span>
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row(
              t("compare.row.match"),
              ({ r }) =>
                r.excluded ? (
                  <span class="text-amber-800">
                    <strong>{t("compare.notSuggested")}</strong>
                    <span class="block text-xs">{msgText(strings, lang, r.excluded)}</span>
                  </span>
                ) : (
                  <span class="text-lg font-bold text-leaf">{t("results.match", { n: r.score })}</span>
                ),
              bestMatch,
            )}
            {row(
              t("compare.row.travel", { city: from }),
              ({ r }) => (
                <span>
                  <span aria-hidden="true">{MODE_EMOJI[r.travel.mode]} </span>
                  {travelLine(t, r)}
                </span>
              ),
              bestTravel,
            )}
            {row(t("compare.row.days"), ({ d, r }) => (
              <span>
                {d.days[0] === d.days[1] ? t("common.days", { n: d.days[0] }) : t("dest.idealDays", { min: d.days[0], ideal: d.days[1] })}
                <span class="block text-xs text-muted">{t("compare.daysThere", { n: t("common.days", { n: Math.round(r.daysThere * 2) / 2 }) })}</span>
              </span>
            ))}
            {row(t("compare.row.best"), ({ d }) => (
              <span>
                {monthRanges(d.best, monthNames) ?? t("compare.allYear")}
                <MonthDots best={d.best} peak={d.peak} month={query.month} names={monthNames} />
              </span>
            ))}
            {row(t("compare.row.season", { month }), ({ d }) => {
              const s = seasonIn(d, query.month);
              const cls = s === "good" ? "text-leaf" : s === "closed" ? "text-red-800" : "text-amber-800";
              return <span class={`font-semibold ${cls}`}>{t(`compare.season.${s}`)}</span>;
            })}
            {row(t("compare.row.crowd", { month }), ({ d }) => {
              const c = crowdIn(d, query);
              return (
                <span class={c === "calm" ? "" : "text-amber-800"}>
                  {c === "calm" ? "🙂 " : "👥 "}
                  {t(`compare.crowd.${c}`)}
                </span>
              );
            })}
            {row(t("compare.row.budget"), ({ d }) => t(`finder.budget.${d.budget}`))}
            {row(t("compare.row.altitude"), ({ d }) =>
              d.stayAltitudeM >= 500 ? `⛰️ ${t("compare.altitude", { m: d.stayAltitudeM.toLocaleString("en-IN") })}` : t("compare.lowAltitude"),
            )}
            {row(
              t("compare.row.fit"),
              ({ d }) => {
                const n = groupFit(d, query);
                return (
                  <span>
                    <span aria-hidden="true" class="tracking-widest text-accent-dark">
                      {"●".repeat(n)}
                      <span class="text-stone-300">{"●".repeat(5 - n)}</span>
                    </span>
                    <span class="block text-xs text-muted">
                      {[t(`finder.group.${query.group}`), query.kids && t("finder.kids"), query.seniors && t("finder.seniors")].filter(Boolean).join(" + ")}
                      {" · "}
                      {t("compare.fitOf", { n })}
                    </span>
                  </span>
                );
              },
              bestFit,
            )}
            {row(t("compare.row.why"), ({ r }) => (
              <ul class="space-y-1 text-[0.8125rem] leading-snug">
                {r.reasons.slice(0, 3).map((m) => (
                  <li class="flex gap-1">
                    <span aria-hidden="true" class="text-leaf">
                      ✓
                    </span>
                    {msgText(strings, lang, m)}
                  </li>
                ))}
                {r.warnings.map((m) => (
                  <li class="flex gap-1 text-amber-800">
                    <span aria-hidden="true">⚠</span>
                    {msgText(strings, lang, m)}
                  </li>
                ))}
              </ul>
            ))}
            {row(t("compare.row.festivals", { month }), ({ d }) => {
              const list = festivalsIn(data.festivals, d.id, query.month);
              return list.length ? (
                <ul class="space-y-1 text-[0.8125rem] leading-snug">
                  {list.map((f) => (
                    <li>
                      🎉 {f.name}
                      <span class="block text-xs text-muted">{fmtFestRange(f, monthNames)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span class="text-muted">{t("compare.none.dash")}</span>
              );
            })}
            <tr>
              <th scope="row" class="sticky left-0 z-10 w-24 min-w-24 bg-stone-50 p-2">
                <span class="sr-only">{t("compare.plan")}</span>
              </th>
              {cols.map(({ d }) => (
                <td class="min-w-38 p-2 align-top">
                  <a href={`${langHref(`/d/${d.id}`, lang)}?${qs}`} class="btn btn-primary w-full px-3 text-sm">
                    {t("compare.plan")} →
                  </a>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-xs text-muted">{t("results.approx")}</p>

      <VoteAll t={t} lang={lang} ids={ids} />

      <section class="card mt-6 p-4" aria-labelledby="cmp-share-h">
        <h2 id="cmp-share-h" class="mb-2 font-semibold">
          {t("compare.share.heading")}
        </h2>
        <ShareBar
          lang={lang}
          title={t("compare.share.title", { names: cols.map((c) => c.d.name).join(" vs ") })}
          text={shareText}
          url={`${location.origin}${location.pathname}?${compareSearch(ids, qs)}`}
          card={{
            title: cols.map((c) => c.d.name).join(" vs "),
            subtitle: summary,
            photoUrl: thumbUrl(cols[0]?.d.photo?.url, 960),
          }}
        />
      </section>
    </div>
  );
}

/** 12 small cells: best months filled green, crowded months dotted, the trip month outlined. */
function MonthDots({ best, peak, month, names }: { best: number[]; peak: number[]; month: number; names: string[] }) {
  return (
    <ol class="mt-1.5 grid grid-cols-6 gap-0.5" aria-hidden="true">
      {names.map((n, i) => {
        const m = i + 1;
        return (
          <li
            title={n}
            class={`relative grid h-5 place-items-center rounded text-[0.6rem] font-semibold leading-none ${
              best.includes(m) ? "bg-leaf text-white" : "bg-stone-100 text-muted"
            } ${m === month ? "ring-2 ring-ink ring-offset-1" : ""}`}
          >
            {n.slice(0, 1)}
            {peak.includes(m) && <span class="absolute right-0.5 top-0.5 size-1 rounded-full bg-accent" />}
          </li>
        );
      })}
    </ol>
  );
}

/** Add every compared place to the group-vote shortlist (max 5), then link to /vote/new. */
function VoteAll({ t, lang, ids }: { t: Tr; lang: Lang; ids: string[] }) {
  const list = useShortlist();
  const [full, setFull] = useState(false);
  const allIn = ids.every((id) => list.includes(id));
  const add = () => {
    const merged = [...new Set([...getShortlist(), ...ids])];
    if (merged.length > MAX_SHORTLIST) return setFull(true);
    setFull(false);
    setShortlist(merged);
  };
  return (
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={allIn}
        onClick={add}
        disabled={allIn}
        class={`btn ${allIn ? "bg-green-50 text-green-800 ring-1 ring-leaf disabled:opacity-100" : "btn-accent"}`}
      >
        🗳️ {t(allIn ? "compare.addedAll" : "compare.addAll")}
      </button>
      {allIn && list.length >= 2 && (
        <a href={langHref("/vote/new", lang)} class="btn btn-ghost">
          {t("compare.startVote")} →
        </a>
      )}
      <p role="status" class={full ? "w-full text-sm text-accent-ink" : "sr-only"}>
        {full ? t("compare.voteFull", { max: MAX_SHORTLIST }) : ""}
      </p>
    </div>
  );
}
