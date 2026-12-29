/**
 * Results island: reads the query from the URL, loads the bundle, ranks with the engine and shows
 * a list ⇄ Weekend Map, "Why not X?" and a share bar (WhatsApp text of the top 5).
 * The start can be a curated city, a town/suburb or a rounded GPS point (`at`/`n`/`me` params, see lib/query).
 */
import { useEffect, useMemo, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { explain, haversineKm, rank } from "@kc/engine";
import type { DataBundle, Destination, Query, Result } from "@kc/schema";
import {
  fmtDays,
  MODE_EMOJI,
  langHref,
  makeT,
  msgText,
  originName,
  originText,
  querySummary,
  STATE_NAMES,
  thumbUrl,
  travelBand,
  travelLine,
  type Dict,
  type Lang,
  type Tr,
} from "../../lib/format";
import { loadBundle, RADIUS_MAX, RADIUS_STEP, readQuery, withRememberedOrigin, writeQuery, type OriginPlace } from "../../lib/query";
import ShareBar from "../../components/share/ShareBar";
import AddToVote from "../../components/vote/AddToVote";
import { useShortlist } from "../../components/vote/store";
import { compareSearch, getCompare, MAX_COMPARE, setCompare, toggleId } from "../compare/store";
import type { WeekendMapProps } from "../../components/map/WeekendMap";

export interface ResultsProps {
  lang: Lang;
  strings: Dict;
}

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "nocity" }
  | { kind: "ready"; data: DataBundle; query: Query; place?: OriginPlace; results: Result[] };

const PAGE = 20;

export default function Results({ lang, strings }: ResultsProps) {
  const t = makeT(strings);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [view, setView] = useState<"list" | "map">("list");
  const [shown, setShown] = useState(PAGE);
  const [MapView, setMapView] = useState<ComponentType<WeekendMapProps> | null>(null);
  const [compare, setCompareIds] = useState<string[]>([]);
  const [compareFull, setCompareFull] = useState(false);
  const shortlist = useShortlist();
  useEffect(() => setCompareIds(getCompare()), []);
  useEffect(() => {
    if (!compareFull) return;
    const timer = setTimeout(() => setCompareFull(false), 4000);
    return () => clearTimeout(timer);
  }, [compareFull]);
  function toggleCompare(id: string) {
    const next = toggleId(compare, id);
    if (!next) return setCompareFull(true);
    setCompareFull(false);
    setCompareIds(next);
    setCompare(next);
  }

  function load() {
    setState({ kind: "loading" });
    loadBundle()
      .then((data) => {
        const ids = data.cities.map((c) => c.id);
        const { query, hasCity, place } = withRememberedOrigin(readQuery(location.search, ids), ids);
        if (!hasCity) return setState({ kind: "nocity" });
        setState({ kind: "ready", data, query, place, results: rank(query, data) });
      })
      .catch(() => setState({ kind: "error" }));
  }
  useEffect(load, []);

  useEffect(() => {
    if (view === "map" && !MapView) import("../../components/map/WeekendMap").then((m) => setMapView(() => m.default));
  }, [view]);

  if (state.kind === "loading")
    return (
      <p role="status" class="py-10 text-center text-muted">
        {t("results.loading")}
      </p>
    );
  if (state.kind === "error")
    return (
      <div class="py-10 text-center">
        <p>{t("results.error")}</p>
        <button type="button" class="mt-3 min-h-11 rounded-full bg-brand px-5 font-semibold text-white" onClick={load}>
          {t("results.retry")}
        </button>
      </div>
    );
  if (state.kind === "nocity")
    return (
      <div class="py-10 text-center">
        <p>{t("results.noCity")}</p>
        <a href={langHref("/", lang)} class="mt-3 inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white">
          {t("results.start")}
        </a>
      </div>
    );

  const { data, query, place, results } = state;
  const city = data.cities.find((c) => c.id === query.originId)!;
  const from = originName(city.name, place); // "Whitefield" / "Whitefield, Bengaluru" / "Bengaluru"
  const dests = new Map(data.destinations.map((d) => [d.id, d]));
  const qs = writeQuery(query, undefined, place);
  // share the full query (incl. at/n/me when the start came from kc.place, not the URL) so friends see the same start
  const shareUrl = `${location.origin}${location.pathname}?${qs}`;
  const picked = compare.filter((id) => dests.has(id));
  const summary = querySummary(t, query, originText(t, city.name, place));

  function select(id: string) {
    const i = results.findIndex((r) => r.id === id);
    if (i >= shown) setShown(i + 1);
    setView("list");
    requestAnimationFrame(() => document.getElementById(`r-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  const top5 = results.slice(0, 5);
  const shareText = [
    `*${t("results.share.title", { city: from })}*`,
    t("results.share.intro", { summary }),
    "",
    ...top5.map((r, i) => `${i + 1}. *${dests.get(r.id)?.name}* – ${t("results.match", { n: r.score })} · ${travelLine(t, r)}`),
    "",
    t("results.share.footer"),
  ].join("\n");
  const first = top5[0] && dests.get(top5[0].id);

  return (
    <div>
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-sm text-muted">{summary}</p>
        {query.longWeekend && <span class="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium">{t("results.lw")}</span>}
        <a href={`${langHref("/", lang)}?${qs}`} class="ml-auto inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-4 text-sm font-medium">
          ✏️ {t("results.edit")}
        </a>
      </div>

      {results.length === 0 ? (
        <Empty t={t} widen={query.maxKm ? widenLink(query, data, place, lang) : undefined} />
      ) : (
        <>
          <div class="mt-3 flex items-center justify-between gap-2">
            <h2 class="font-semibold">{t("results.count", { n: results.length })}</h2>
            <div role="group" aria-label={t("results.view.label")} class="inline-flex rounded-full bg-stone-200 p-1">
              {(["list", "map"] as const).map((v) => (
                <button
                  type="button"
                  aria-pressed={view === v}
                  class={`min-h-10 whitespace-nowrap rounded-full px-4 text-sm font-medium ${view === v ? "bg-white shadow-sm" : ""}`}
                  onClick={() => setView(v)}
                >
                  {v === "list" ? "☰ " : "🗺️ "}
                  {t(`results.view.${v}`)}
                </button>
              ))}
            </div>
          </div>

          {view === "map" ? (
            <section class="mt-3" aria-label={t("results.mapTitle", { city: from })}>
              <h3 class="mb-2 text-sm font-semibold">{t("results.mapTitle", { city: from })}</h3>
              {MapView ? (
                <MapView
                  lang={lang}
                  origin={{ name: from, lat: place?.lat ?? city.lat, lng: place?.lng ?? city.lng }}
                  points={results.map((r) => {
                    const d = dests.get(r.id)!;
                    return { id: r.id, name: d.name, lat: d.lat, lng: d.lng, band: travelBand(r), score: r.score };
                  })}
                  onSelect={select}
                />
              ) : (
                <div class="h-80 animate-pulse rounded-xl bg-stone-200" />
              )}
            </section>
          ) : (
            <ol class="mt-3 space-y-3">
              {results.slice(0, shown).map((r) => (
                <Card
                  key={r.id}
                  r={r}
                  d={dests.get(r.id)!}
                  t={t}
                  lang={lang}
                  strings={strings}
                  qs={qs}
                  awayKm={query.maxKm ? Math.round(haversineKm({ lat: place?.lat ?? city.lat, lng: place?.lng ?? city.lng }, dests.get(r.id)!)) : undefined}
                  comparing={picked.includes(r.id)}
                  onCompare={() => toggleCompare(r.id)}
                />
              ))}
            </ol>
          )}
          {view === "list" && shown < results.length && (
            <button
              type="button"
              class="mt-3 min-h-11 w-full rounded-xl border border-stone-300 bg-white font-medium"
              onClick={() => setShown((n) => n + PAGE)}
            >
              {t("results.showMore")}
            </button>
          )}
          <p class="mt-3 text-xs text-muted">{t("results.approx")}</p>

          <section class="mt-6 rounded-2xl bg-white p-4 ring-1 ring-stone-200" aria-labelledby="share-h">
            <h2 id="share-h" class="mb-2 font-semibold">
              {t("results.share.heading")}
            </h2>
            <ShareBar
              lang={lang}
              title={t("results.share.title", { city: from })}
              text={shareText}
              url={shareUrl}
              card={{
                title: t("results.share.title", { city: from }),
                subtitle: top5.map((r) => dests.get(r.id)?.name).join(" · "),
                badge: summary,
                photoUrl: thumbUrl(first?.photo?.url, 960),
              }}
            />
          </section>
        </>
      )}

      <WhyNot t={t} lang={lang} strings={strings} data={data} query={query} results={results} />

      <p role="status" class={compareFull ? "fixed inset-x-4 bottom-36 z-40 mx-auto max-w-sm rounded-xl bg-ink px-4 py-3 text-center text-sm text-white shadow-lg" : "sr-only"}>
        {compareFull ? t("results.compare.full", { max: MAX_COMPARE }) : ""}
      </p>
      {picked.length > 0 && (
        <>
          <div class="h-20" aria-hidden="true" />
          <CompareBar
            t={t}
            n={picked.length}
            href={`${langHref("/compare", lang)}?${compareSearch(picked, qs)}`}
            names={picked.map((id) => dests.get(id)!.name)}
            raised={shortlist.length > 0}
            onClear={() => {
              setCompareIds([]);
              setCompare([]);
            }}
          />
        </>
      )}
    </div>
  );
}

/** Sticky "Compare (n)" bar; sits above the group-vote bar when that one is showing. */
function CompareBar(props: { t: Tr; n: number; href: string; names: string[]; raised: boolean; onClear: () => void }) {
  const { t, n, href, names, raised, onClear } = props;
  return (
    <div
      role="region"
      aria-label={t("results.compare.bar")}
      class={`fixed inset-x-0 z-30 px-3 ${raised ? "bottom-[4.25rem]" : "bottom-0"}`}
      style={raised ? undefined : { paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
    >
      <div class="card mx-auto flex max-w-3xl items-center gap-2 p-2 pl-4 shadow-lg">
        <p class="min-w-0 flex-1 truncate text-sm">
          <span class="font-semibold">⇄ {names.join(" · ")}</span>
          {n < 2 && <span class="block text-xs text-muted">{t("results.compare.needMore")}</span>}
        </p>
        <button type="button" class="btn btn-ghost shrink-0 px-3 text-sm" onClick={onClear}>
          {t("results.compare.clear")}
        </button>
        {n >= 2 && (
          <a href={href} class="btn btn-primary shrink-0 px-4 text-sm">
            {t("results.compare.cta", { n })}
          </a>
        )}
      </div>
    </div>
  );
}

function Card(props: {
  r: Result;
  d: Destination;
  t: Tr;
  lang: Lang;
  strings: Dict;
  qs: string;
  /** straight-line km from the start (shown only for a radius search) */
  awayKm?: number | undefined;
  comparing: boolean;
  onCompare: () => void;
}) {
  const { r, d, t, lang, strings, qs, awayKm, comparing, onCompare } = props;
  const link = `${langHref(`/d/${d.id}`, lang)}?${qs}`;
  return (
    <li id={`r-${d.id}`} class="scroll-mt-20 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
      <div class="flex gap-3 p-3">
        <a href={link} class="shrink-0" tabIndex={-1} aria-hidden="true">
          {d.photo ? (
            <img
              src={thumbUrl(d.photo.url, 330)}
              alt=""
              loading="lazy"
              decoding="async"
              width="96"
              height="96"
              class="size-24 rounded-xl bg-stone-200 object-cover"
            />
          ) : (
            <div class="grid size-24 place-items-center rounded-xl bg-orange-50 text-3xl">🏞️</div>
          )}
        </a>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h3 class="font-bold leading-tight [overflow-wrap:anywhere]">
                <a href={link} class="hover:underline">
                  {d.name}
                </a>
              </h3>
              <p class="text-xs text-muted">{STATE_NAMES[d.state] ?? d.state}</p>
            </div>
            <div class="flex shrink-0 flex-col items-end">
              <span class="rounded-full bg-leaf/10 px-2 py-0.5 text-sm font-bold text-leaf">{t("results.match", { n: r.score })}</span>
              <button
                type="button"
                aria-pressed={comparing}
                aria-label={t("results.compare.aria", { name: d.name })}
                onClick={onCompare}
                class={`-mr-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-xs font-semibold ${comparing ? "text-brand" : "text-muted hover:text-brand"}`}
              >
                <span
                  aria-hidden="true"
                  class={`grid size-4 place-items-center rounded border text-[0.65rem] leading-none ${comparing ? "border-brand bg-brand text-white" : "border-stone-300 bg-white"}`}
                >
                  {comparing ? "✓" : ""}
                </span>
                {t("results.compare.toggle")}
              </button>
            </div>
          </div>
          <p class="mt-1 text-sm">
            {MODE_EMOJI[r.travel.mode]} {travelLine(t, r)} · {t(r.daysThere === 1 ? "results.dayThere" : "results.daysThere", { n: fmtDays(r.daysThere) })}
          </p>
          {awayKm !== undefined && <p class="mt-0.5 text-xs text-muted">{t("results.away", { km: awayKm })}</p>}
        </div>
      </div>
      {(r.reasons.length > 0 || r.warnings.length > 0) && (
        <ul class="space-y-0.5 px-3 pb-2 text-sm">
          {r.reasons.slice(0, 2).map((m) => (
            <li class="flex gap-1.5">
              <span aria-hidden="true" class="text-leaf">
                ✓
              </span>
              {msgText(strings, lang, m)}
            </li>
          ))}
          {r.warnings.map((m) => (
            <li class="flex gap-1.5 text-amber-800">
              <span aria-hidden="true">⚠</span>
              {msgText(strings, lang, m)}
            </li>
          ))}
        </ul>
      )}
      <div class="flex items-center gap-2 border-t border-stone-100 px-3 py-2 [&>*:first-child]:min-w-0">
        <AddToVote lang={lang} destinationId={d.id} name={d.name} />
        <a href={link} class="ml-auto inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
          {t("results.details")} →
        </a>
      </div>
    </li>
  );
}

/**
 * "Go further" link for a radius search with no results: the smallest 50 km step that finds ≥ 3 places
 * (or as many as exist without a limit); past RADIUS_MAX it removes the limit.
 */
function widenLink(query: Query, data: DataBundle, place: OriginPlace | undefined, lang: Lang): { href: string; km?: number } {
  const unlimited = rank({ ...query, maxKm: undefined }, data).length;
  const want = Math.min(3, unlimited);
  let km: number | undefined;
  for (let r = (query.maxKm ?? 0) + RADIUS_STEP; r <= RADIUS_MAX; r += RADIUS_STEP) {
    if (rank({ ...query, maxKm: r }, data).length >= Math.max(1, want)) {
      km = r;
      break;
    }
  }
  const next: Query = { ...query };
  if (km) next.maxKm = km;
  else delete next.maxKm;
  return { href: `${langHref("/results", lang)}?${writeQuery(next, undefined, place)}`, km };
}

function Empty({ t, widen }: { t: Tr; widen?: { href: string; km?: number } }) {
  return (
    <div class="mt-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
      <h2 class="text-lg font-bold">{t("results.empty.title")}</h2>
      {widen && (
        <a href={widen.href} class="btn btn-primary mt-3">
          {widen.km ? t("results.empty.widen", { km: widen.km }) : t("results.empty.anyDistance")} →
        </a>
      )}
      <p class="mt-3 text-sm text-muted">{t("results.empty.body")}</p>
      <ul class="mt-2 list-disc space-y-1 pl-5 text-sm">
        {[1, 2, 3, 4].map((i) => (
          <li>{t(`results.empty.tip${i}`)}</li>
        ))}
      </ul>
    </div>
  );
}

function WhyNot(props: { t: Tr; lang: Lang; strings: Dict; data: DataBundle; query: Query; results: Result[] }) {
  const { t, lang, strings, data, query, results } = props;
  const [id, setId] = useState("");
  const sorted = useMemo(() => [...data.destinations].sort((a, b) => a.name.localeCompare(b.name)), [data]);
  const res = useMemo(() => (id ? explain(query, data, id) : undefined), [id, query, data]);
  const pos = results.findIndex((r) => r.id === id);

  return (
    <section class="mt-6 rounded-2xl bg-white p-4 ring-1 ring-stone-200" aria-labelledby="whynot-h">
      <h2 id="whynot-h" class="font-semibold">
        🤔 {t("results.whyNot.title")}
      </h2>
      <p class="mt-1 text-sm text-muted">{t("results.whyNot.body")}</p>
      <label class="mt-2 block text-sm">
        <span class="sr-only">{t("results.whyNot.label")}</span>
        <select
          class="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-2 text-base"
          value={id}
          onChange={(e) => setId((e.currentTarget as HTMLSelectElement).value)}
        >
          <option value="">{t("results.whyNot.placeholder")}</option>
          {sorted.map((d) => (
            <option value={d.id}>{d.name}</option>
          ))}
        </select>
      </label>
      <div aria-live="polite" class="mt-3 text-sm">
        {id && !res && <p>{t("results.whyNot.unknown")}</p>}
        {res?.excluded && (
          <p>
            <strong>{t("results.whyNot.excluded")}</strong> {msgText(strings, lang, res.excluded)}
          </p>
        )}
        {res && !res.excluded && (
          <>
            <p>
              {pos >= 0
                ? t("results.whyNot.rank", { rank: pos + 1, total: results.length, score: res.score })
                : t("results.match", { n: res.score })}
            </p>
            <ul class="mt-1 space-y-0.5">
              {res.reasons.map((m) => (
                <li>✓ {msgText(strings, lang, m)}</li>
              ))}
              {res.warnings.map((m) => (
                <li class="text-amber-800">⚠ {msgText(strings, lang, m)}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
