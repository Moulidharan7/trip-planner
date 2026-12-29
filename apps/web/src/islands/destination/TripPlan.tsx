/**
 * Personal part of a destination page. With a query in the URL: travel options from the user's start
 * (city, town or rounded GPS point), match reasons/warnings and the day-by-day plan (+ WhatsApp share).
 * Without: a mini "plan from your city" form.
 */
import { useEffect, useState } from "preact/hooks";
import { buildItinerary, explain } from "@kc/engine";
import type { City, DataBundle, Destination, ItineraryDay, Query, Result } from "@kc/schema";
import {
  fmtDays,
  langHref,
  makeT,
  MODE_EMOJI,
  itemText, msgText,
  optionLine,
  originName,
  originText,
  PLACE_EMOJI,
  querySummary,
  thumbUrl,
  travelLine,
  type Dict,
  type Lang,
  type Tr,
} from "../../lib/format";
import {
  applyOrigin,
  GROUPS,
  loadBundle,
  MAX_DAYS,
  readQuery,
  rememberOrigin,
  withRememberedOrigin,
  writeQuery,
  type OriginPlace,
} from "../../lib/query";
import Chip from "../../components/ui/Chip";
import CityPicker from "../../components/ui/CityPicker";
import ShareBar from "../../components/share/ShareBar";

export interface TripPlanProps {
  lang: Lang;
  strings: Dict;
  destId: string;
  cities: City[];
}

type Plan = { dest: Destination; query: Query; place?: OriginPlace; city: City; result: Result; days: ItineraryDay[] };

export default function TripPlan({ lang, strings, destId, cities }: TripPlanProps) {
  const t = makeT(strings);
  const [mode, setMode] = useState<"init" | "form" | "loading" | "plan" | "error">("init");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [query, setQuery] = useState<Query | null>(null);
  const [place, setPlace] = useState<OriginPlace | null>(null);

  useEffect(() => {
    const ids = cities.map((c) => c.id);
    const read = readQuery(location.search, ids);
    if (!read.hasCity) {
      // no trip in the URL: prefill the form with the remembered city / town / GPS point
      const saved = withRememberedOrigin(read, ids);
      setQuery(saved.query);
      setPlace(saved.place ?? null);
      return setMode("form");
    }
    const { query: q, place: start } = read;
    setQuery(q);
    setPlace(start ?? null);
    setMode("loading");
    loadBundle()
      .then((data: DataBundle) => {
        const dest = data.destinations.find((d) => d.id === destId);
        const result = dest && explain(q, data, destId);
        const city = cities.find((c) => c.id === q.originId)!;
        if (!dest || !result) return setMode("error");
        setPlan({ dest, query: q, place: start, city, result, days: buildItinerary(dest, result, q.days, q.pace ?? "relaxed") });
        setMode("plan");
      })
      .catch(() => setMode("error"));
  }, []);

  if (mode === "init") return <div class="min-h-24" />;
  if (mode === "loading")
    return (
      <p role="status" class="rounded-2xl bg-white p-4 text-muted ring-1 ring-stone-200">
        {t("dest.plan.loading")}
      </p>
    );
  if (mode === "error" || (mode === "form" && query)) return <PlanForm t={t} cities={cities} initial={query!} initialPlace={place} />;
  if (!plan) return null;
  return <PlanView t={t} lang={lang} strings={strings} plan={plan} />;
}

function PlanView({ t, lang, strings, plan }: { t: Tr; lang: Lang; strings: Dict; plan: Plan }) {
  const { dest, query, place, city, result, days } = plan;
  const from = originName(city.name, place);
  const summary = querySummary(t, query, originText(t, city.name, place));
  const qs = writeQuery(query, undefined, place);
  const shareText = [
    `*${t("dest.plan.share.title", { days: query.days, name: dest.name })}*`,
    t("dest.plan.share.from", { city: from, summary }),
    `${MODE_EMOJI[result.travel.mode]} ${travelLine(t, result)}`,
    "",
    ...days.flatMap((d) => [
      `*${msgText(strings, lang, d.title)}*`,
      ...d.items.map((i) => `• ${i.placeType ? PLACE_EMOJI[i.placeType] + " " : ""}${itemText(strings, lang, i)}`),
      "",
    ]),
  ].join("\n");

  return (
    <section class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-orange-200" aria-labelledby="plan-h">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="plan-h" class="text-lg font-bold">
            {t("dest.plan.title", { city: from })}
          </h2>
          <p class="text-sm text-muted">{summary}</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="rounded-full bg-leaf/10 px-2 py-0.5 text-sm font-bold text-leaf">{t("results.match", { n: result.score })}</span>
          <a href={`${langHref("/results", lang)}?${qs}`} class="inline-flex min-h-11 items-center px-2 text-sm text-sky underline">
            {t("dest.back")}
          </a>
        </div>
      </div>

      {result.excluded && (
        <p class="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <strong>{t("dest.plan.excluded")}</strong> {msgText(strings, lang, result.excluded)}
        </p>
      )}
      {(result.reasons.length > 0 || result.warnings.length > 0) && (
        <ul class="mt-3 space-y-0.5 text-sm">
          {result.reasons.map((m) => (
            <li>
              <span class="text-leaf" aria-hidden="true">
                ✓{" "}
              </span>
              {msgText(strings, lang, m)}
            </li>
          ))}
          {result.warnings.map((m) => (
            <li class="text-amber-800">
              <span aria-hidden="true">⚠ </span>
              {msgText(strings, lang, m)}
            </li>
          ))}
        </ul>
      )}

      <h3 class="mt-4 font-semibold">{t("dest.plan.options")}</h3>
      <ul class="mt-2 space-y-2">
        {result.options.map((o, i) => (
          <li class={`flex items-center gap-3 rounded-xl p-3 text-sm ${i === 0 ? "bg-orange-50 ring-1 ring-orange-200" : "bg-stone-50"}`}>
            <span aria-hidden="true" class="text-xl">
              {MODE_EMOJI[o.mode]}
            </span>
            <span class="flex-1">
              {optionLine(t, o)}
              <span class="block text-xs text-muted">{t("dest.plan.dayCost", { n: fmtDays(o.dayCost) })}</span>
            </span>
            {i === 0 && <span class="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-white">{t("dest.plan.best")}</span>}
          </li>
        ))}
      </ul>
      <p class="mt-1 text-xs text-muted">
        {t(result.daysThere === 1 ? "results.dayThere" : "results.daysThere", { n: fmtDays(result.daysThere) })} ·{" "}
        {t("common.approx")}
      </p>

      <h3 class="mt-4 font-semibold">{t("dest.plan.dayByDay")}</h3>
      <ol class="mt-2 space-y-3">
        {days.map((d) => (
          <li class="rounded-xl border border-stone-200 p-3">
            <h4 class="font-semibold text-brand-dark">{msgText(strings, lang, d.title)}</h4>
            <ul class="mt-1 space-y-1 text-sm">
              {d.items.map((i) => (
                <li class="flex gap-2">
                  <span aria-hidden="true">
                    {i.kind === "travel" ? MODE_EMOJI[result.travel.mode] : i.kind === "leisure" ? "☕" : i.placeType ? PLACE_EMOJI[i.placeType] : "📍"}
                  </span>
                  <span>{itemText(strings, lang, i)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <div class="mt-4">
        <ShareBar
          lang={lang}
          title={t("dest.plan.share.title", { days: query.days, name: dest.name })}
          text={shareText}
          url={location.href}
          card={{
            title: dest.name,
            subtitle: t("dest.plan.share.from", { city: from, summary }),
            badge: t("results.match", { n: result.score }),
            photoUrl: thumbUrl(dest.photo?.url, 960),
          }}
        />
      </div>
    </section>
  );
}

function PlanForm({ t, cities, initial, initialPlace }: { t: Tr; cities: City[]; initial: Query; initialPlace: OriginPlace | null }) {
  const [q, setQ] = useState<Query>(initial);
  const [place, setPlace] = useState<OriginPlace | null>(initialPlace);
  const [error, setError] = useState("");
  return (
    <form
      class="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200"
      onSubmit={(e) => {
        e.preventDefault();
        if (!q.originId) return setError(t("finder.needCity"));
        rememberOrigin(q.originId, place);
        location.search = writeQuery(q, undefined, place);
      }}
    >
      <div>
        <h2 class="text-lg font-bold">{t("dest.plan.form.title")}</h2>
        <p class="text-sm text-muted">{t("dest.plan.form.body")}</p>
      </div>
      <CityPicker
        t={t}
        id="plan-city"
        label={t("dest.plan.form.city")}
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
      <label class="flex items-center gap-3 text-sm">
        {t("dest.plan.form.days")}
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_DAYS}
          class="min-h-11 w-20 rounded-lg border border-stone-300 px-2 text-base"
          value={q.days}
          onInput={(e) => {
            const n = Number((e.currentTarget as HTMLInputElement).value);
            if (n >= 1) setQ({ ...q, days: Math.min(MAX_DAYS, Math.round(n)) });
          }}
        />
      </label>
      <div class="flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <Chip key={g} pressed={q.group === g} onClick={() => setQ({ ...q, group: g })}>
            {t(`finder.group.${g}`)}
          </Chip>
        ))}
      </div>
      <button type="submit" class="min-h-12 w-full rounded-xl bg-brand font-semibold text-white hover:bg-brand-dark">
        {t("dest.plan.form.submit")}
      </button>
    </form>
  );
}
