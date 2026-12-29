/**
 * Home-page finder: one-line natural-language box (parseQuery fills the form) + 3-tap form
 * (city → how long → who) with optional filters. Submits to /results?<short params>.
 * Prefills from the URL (so "Change" on results comes back here) and remembers the origin in kc.city
 * (+ kc.place for a town / GPS start point).
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { defaultQuery, parseQuery } from "@kc/engine";
import type { City, Query, TravelMode } from "@kc/schema";
import { langHref, makeT, type Dict, type Lang } from "../../lib/format";
import {
  applyOrigin,
  cleanRadius,
  GROUPS,
  INTERESTS,
  LANDSCAPES,
  MAX_DAYS,
  MODES,
  readQuery,
  rememberOrigin,
  withRememberedOrigin,
  writeQuery,
  type OriginPlace,
} from "../../lib/query";
import Chip from "../../components/ui/Chip";
import CityPicker from "../../components/ui/CityPicker";
import RadiusSlider from "../../components/ui/RadiusSlider";

export interface FinderProps {
  lang: Lang;
  strings: Dict;
  cities: City[];
}

const DAY_CHIPS = [1, 2, 3, 5, 7] as const;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function Finder({ lang, strings, cities }: FinderProps) {
  const t = makeT(strings);
  const [q, setQ] = useState<Query>(() => defaultQuery(""));
  const [place, setPlace] = useState<OriginPlace | null>(null);
  const [custom, setCustom] = useState(false);
  const [nl, setNl] = useState("");
  const [nlMsg, setNlMsg] = useState("");
  const [cityError, setCityError] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // hydrate from URL / localStorage after mount (static HTML can't know either)
  useEffect(() => {
    const ids = cities.map((c) => c.id);
    const { query, place: start } = withRememberedOrigin(readQuery(location.search, ids), ids);
    setQ(query);
    setPlace(start ?? null);
    setCustom(!(DAY_CHIPS as readonly number[]).includes(query.days));
    const filtersSet =
      query.landscapes.length || query.interests.length || query.budget || query.hiddenGems || !query.overnightOK ||
      query.modes.length < MODES.length || query.pace === "packed";
    if (filtersSet) setMoreOpen(true);
  }, []);

  const set = (patch: Partial<Query>) => setQ((prev) => ({ ...prev, ...patch }));

  function setCity(id: string, start: OriginPlace | null) {
    setQ((prev) => applyOrigin(prev, id, start));
    setPlace(start);
    rememberOrigin(id, start);
    setCityError("");
  }

  function go(query: Query, start: OriginPlace | null) {
    if (!query.originId) {
      setCityError(t("finder.needCity"));
      document.getElementById("finder-city")?.focus();
      return;
    }
    rememberOrigin(query.originId, start);
    location.href = `${langHref("/results", lang)}?${writeQuery(query, undefined, start)}`;
  }

  function onNl(e: Event) {
    e.preventDefault();
    if (!nl.trim()) return;
    const parsed = parseQuery(nl, cities);
    let next: Query = { ...q, ...parsed };
    // a city named in the sentence replaces the picked town / GPS point
    const start = parsed.originId && parsed.originId !== q.originId ? null : place;
    if (!start) next = applyOrigin(next, next.originId, null);
    setPlace(start);
    if (next.days) next.days = Math.min(MAX_DAYS, Math.max(1, Math.round(next.days)));
    const radius = cleanRadius(next.maxKm);
    if (radius) next.maxKm = radius;
    else delete next.maxKm;
    setQ(next);
    setCustom(!(DAY_CHIPS as readonly number[]).includes(next.days));
    if (next.landscapes.length || next.interests.length) setMoreOpen(true);
    if (next.originId) {
      setNlMsg(t("finder.nl.understood"));
      go(next, start);
    } else {
      setNlMsg(t("finder.nl.noCity"));
      setCityError(t("finder.needCity"));
      document.getElementById("finder-city")?.focus();
    }
  }

  const section = "rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200";
  const h2 = "mb-3 text-base font-semibold";

  return (
    <div class="space-y-4">
      <form onSubmit={onNl} role="search" class="rounded-2xl bg-white p-2 shadow-sm ring-1 ring-stone-200">
        <label for="finder-nl" class="sr-only">
          {t("finder.nl.label")}
        </label>
        <div class="flex gap-2">
          <input
            id="finder-nl"
            type="search"
            enterKeyHint="go"
            class="min-h-12 w-full min-w-0 rounded-xl bg-paper px-3 text-base"
            placeholder={t("finder.nl.placeholder")}
            value={nl}
            onInput={(e) => setNl((e.currentTarget as HTMLInputElement).value)}
          />
          <button type="submit" class="min-h-12 shrink-0 rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-dark">
            {t("finder.nl.go")}
          </button>
        </div>
        <p role="status" class="px-1 text-sm text-muted empty:hidden">
          {nlMsg}
        </p>
      </form>

      <p class="text-center text-sm text-muted">— {t("finder.or")} —</p>

      <form
        ref={formRef}
        class="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          go(q, place);
        }}
      >
        <section class={section} aria-labelledby="finder-h-city">
          <h2 id="finder-h-city" class={h2}>
            {t("finder.step.city")}
          </h2>
          <CityPicker
            t={t}
            id="finder-city"
            label={t("finder.step.city")}
            cities={cities}
            value={q.originId}
            place={place}
            onChange={setCity}
            error={cityError}
          />
          <RadiusSlider
            t={t}
            value={q.maxKm}
            origin={place ?? cities.find((c) => c.id === q.originId)}
            onChange={(km) =>
              setQ((prev) => {
                const { maxKm: _drop, ...rest } = prev;
                return km ? { ...rest, maxKm: km } : rest;
              })
            }
          />
        </section>

        <section class={section} aria-labelledby="finder-h-when">
          <h2 id="finder-h-when" class={h2}>
            {t("finder.step.when")}
          </h2>
          <div class="flex flex-wrap gap-2">
            {DAY_CHIPS.map((d) => (
              <Chip
                size="lg"
                key={d}
                pressed={!custom && q.days === d}
                onClick={() => {
                  setCustom(false);
                  set({ days: d });
                }}
              >
                {t(`finder.days.${d}`)}
              </Chip>
            ))}
            <Chip size="lg" pressed={custom} onClick={() => setCustom(true)}>
              {t("finder.days.custom")}
            </Chip>
          </div>
          {custom && (
            <label class="mt-3 flex items-center gap-3 text-sm">
              {t("finder.days.customLabel")}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_DAYS}
                class="min-h-11 w-20 rounded-lg border border-stone-300 px-2 text-base"
                value={q.days}
                onInput={(e) => {
                  const n = Number((e.currentTarget as HTMLInputElement).value);
                  if (n >= 1) set({ days: Math.min(MAX_DAYS, Math.round(n)) });
                }}
              />
            </label>
          )}
          <label class="mt-3 flex items-center gap-3 text-sm">
            {t("finder.month")}
            <select
              class="min-h-11 rounded-lg border border-stone-300 bg-white px-2 text-base"
              value={q.month}
              onChange={(e) => set({ month: Number((e.currentTarget as HTMLSelectElement).value) as Query["month"] })}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option value={i + 1}>{t(`month.${i + 1}`)}</option>
              ))}
            </select>
          </label>
          {q.longWeekend && (
            <p class="mt-2">
              <Chip pressed onClick={() => set({ longWeekend: false })}>
                {t("finder.longWeekend")}
              </Chip>
            </p>
          )}
        </section>

        <section class={section} aria-labelledby="finder-h-who">
          <h2 id="finder-h-who" class={h2}>
            {t("finder.step.who")}
          </h2>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {GROUPS.map((g) => (
              <Chip size="lg" key={g} pressed={q.group === g} onClick={() => set({ group: g })}>
                {t(`finder.group.${g}`)}
              </Chip>
            ))}
          </div>
          <div class="mt-3 flex flex-wrap gap-2">
            <Chip pressed={q.kids} onClick={() => set({ kids: !q.kids })}>
              {t("finder.kids")}
            </Chip>
            <Chip pressed={q.seniors} onClick={() => set({ seniors: !q.seniors })}>
              {t("finder.seniors")}
            </Chip>
          </div>
        </section>

        <details
          class={section}
          open={moreOpen}
          onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary class="flex min-h-11 cursor-pointer items-center font-semibold">{t("finder.more")}</summary>
          <div class="mt-3 space-y-4">
            <fieldset>
              <legend class="mb-2 text-sm font-medium">{t("finder.landscapes")}</legend>
              <div class="flex flex-wrap gap-2">
                {LANDSCAPES.map((l) => (
                  <Chip key={l} pressed={q.landscapes.includes(l)} onClick={() => set({ landscapes: toggle(q.landscapes, l) })}>
                    {t(`finder.land.${l}`)}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend class="mb-2 text-sm font-medium">{t("finder.interests")}</legend>
              <div class="flex flex-wrap gap-2">
                {INTERESTS.map((i) => (
                  <Chip key={i} pressed={q.interests.includes(i)} onClick={() => set({ interests: toggle(q.interests, i) })}>
                    {t(`finder.int.${i}`)}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend class="mb-2 text-sm font-medium">{t("finder.budget")}</legend>
              <div class="flex flex-wrap gap-2">
                {([undefined, 1, 2, 3] as const).map((b) => (
                  <Chip key={String(b)} pressed={q.budget === b} onClick={() => set({ budget: b })}>
                    {t(`finder.budget.${b ?? "any"}`)}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend class="mb-2 text-sm font-medium">{t("finder.modes")}</legend>
              <div class="flex flex-wrap gap-2">
                {MODES.map((m: TravelMode) => (
                  <Chip
                    key={m}
                    pressed={q.modes.includes(m)}
                    onClick={() => {
                      const next = toggle(q.modes, m);
                      if (next.length) set({ modes: next });
                    }}
                  >
                    {t(`finder.mode.${m}`)}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend class="mb-2 text-sm font-medium">{t("finder.pace")}</legend>
              <div class="flex flex-wrap gap-2">
                {(["relaxed", "packed"] as const).map((p) => (
                  <Chip key={p} pressed={(q.pace ?? "relaxed") === p} onClick={() => set({ pace: p })}>
                    {t(`finder.pace.${p}`)}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <label class="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                class="size-5 accent-brand"
                checked={q.overnightOK}
                onChange={(e) => set({ overnightOK: (e.currentTarget as HTMLInputElement).checked })}
              />
              <span class="text-sm">{t("finder.overnight")}</span>
            </label>
            <label class="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                class="size-5 accent-brand"
                checked={!!q.hiddenGems}
                onChange={(e) => set({ hiddenGems: (e.currentTarget as HTMLInputElement).checked })}
              />
              <span class="text-sm">{t("finder.hidden")}</span>
            </label>
          </div>
        </details>

        <button
          type="submit"
          class="sticky bottom-3 min-h-14 w-full rounded-2xl bg-accent text-lg font-bold text-ink shadow-lg transition-colors hover:bg-accent-dark"
        >
          {t("finder.submit")} →
        </button>
      </form>
    </div>
  );
}
