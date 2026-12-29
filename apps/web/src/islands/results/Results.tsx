/**
 * Results island: reads the query from the URL, loads the bundle, ranks with the engine and shows
 * a list ⇄ Weekend Map, "Why not X?" and a share bar (WhatsApp text of the top 5).
 * The start can be a curated city, a town/suburb or a rounded GPS point (`at`/`n`/`me` params, see lib/query).
 */
import { useEffect, useMemo, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { explain, rank } from "@kc/engine";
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
import { loadBundle, readQuery, withRememberedOrigin, writeQuery, type OriginPlace } from "../../lib/query";
import ShareBar from "../../components/share/ShareBar";
import AddToVote from "../../components/vote/AddToVote";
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
        <Empty t={t} />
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
                <Card key={r.id} r={r} d={dests.get(r.id)!} t={t} lang={lang} strings={strings} qs={qs} />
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
              url={location.href}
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
    </div>
  );
}

function Card({ r, d, t, lang, strings, qs }: { r: Result; d: Destination; t: Tr; lang: Lang; strings: Dict; qs: string }) {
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
            <span class="shrink-0 rounded-full bg-leaf/10 px-2 py-0.5 text-sm font-bold text-leaf">
              {t("results.match", { n: r.score })}
            </span>
          </div>
          <p class="mt-1 text-sm">
            {MODE_EMOJI[r.travel.mode]} {travelLine(t, r)} · {t(r.daysThere === 1 ? "results.dayThere" : "results.daysThere", { n: fmtDays(r.daysThere) })}
          </p>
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

function Empty({ t }: { t: Tr }) {
  return (
    <div class="mt-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
      <h2 class="text-lg font-bold">{t("results.empty.title")}</h2>
      <p class="mt-1 text-sm text-muted">{t("results.empty.body")}</p>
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
