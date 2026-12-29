/**
 * Long-weekend planner island. Server-rendered with default prefs (central holidays, Sat+Sun off, up to
 * 2 leaves) so the full list is in the static HTML; after hydration the user picks state, weekly off,
 * max leaves and optional holidays. Prefs live in the URL (shareable) and localStorage "kc.lw".
 */
import type { Holiday, LongWeekend } from "@kc/schema";
import { findLongWeekends } from "@kc/engine";
import { useEffect, useMemo, useState } from "preact/hooks";
import ShareBar from "../../components/share/ShareBar";
import { waBold } from "../../components/share/format";
import { href, t, type Lang } from "../../i18n";
import {
  DEFAULT_PREFS,
  LW_STATES,
  MAX_LEAVES,
  WEEKLY_OFFS,
  bestHack,
  daysBetween,
  fmtRange,
  fmtRangeShort,
  holidayName,
  leaveShort,
  prefsFromSearch,
  prefsToSearch,
  readSavedCity,
  readSavedPrefs,
  savePrefs,
  stateName,
  todayISO,
  type Prefs,
} from "./util";
import WindowCard, { Legend, type CityOption } from "./WindowCard";

export interface LongWeekendPlannerProps {
  lang: Lang;
  year: number;
  holidays: Holiday[];
  cities: (CityOption & { state: string })[];
  /** Absolute site origin used for share links before hydration (e.g. https://trippick.kc-api.workers.dev). */
  site: string;
}

export default function LongWeekendPlanner({ lang, year, holidays, cities, site }: LongWeekendPlannerProps) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [city, setCity] = useState<string | undefined>();
  const [today, setToday] = useState<string | undefined>();
  const [origin, setOrigin] = useState(site);
  const [ready, setReady] = useState(false);

  // Restore: URL params > saved prefs > state of the saved city > defaults.
  useEffect(() => {
    const saved = readSavedCity();
    const c = cities.find((x) => x.id === saved);
    if (c) setCity(c.id);
    const fromUrl = prefsFromSearch(location.search);
    const stored = Object.keys(fromUrl).length ? {} : readSavedPrefs();
    const cityState = c && (LW_STATES as string[]).includes(c.state) ? { state: c.state as Prefs["state"] } : {};
    setPrefs({ ...DEFAULT_PREFS, ...cityState, ...stored, ...fromUrl });
    setToday(todayISO());
    setOrigin(location.origin);
    setReady(true);
  }, []);

  // Persist + reflect in the URL (after the first restore only).
  useEffect(() => {
    if (!ready) return;
    savePrefs(prefs);
    history.replaceState(history.state, "", location.pathname + prefsToSearch(prefs) + location.hash);
  }, [prefs, ready]);

  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs((p) => ({ ...p, [k]: v }));

  const windows = useMemo(
    () =>
      findLongWeekends(holidays, {
        from: `${year}-01-01`,
        to: `${year}-12-31`,
        weeklyOff: prefs.weeklyOff,
        maxLeaves: prefs.maxLeaves,
        state: prefs.state || undefined,
        includeRestricted: prefs.restricted,
      }),
    [holidays, year, prefs],
  );

  const upcoming = today ? windows.filter((w) => w.end >= today) : windows;
  const past = today ? windows.filter((w) => w.end < today) : [];
  const natural = windows.filter((w) => w.leavesNeeded === 0).length;
  const hacks = windows.length - natural;
  const best = bestHack(windows);
  const next = upcoming[0];

  const settingsLine = [
    stateName(lang, prefs.state),
    t(lang, `lw.wo.${prefs.weeklyOff}`),
    prefs.maxLeaves === 0 ? t(lang, "lw.upTo0") : t(lang, "lw.upToN", { n: prefs.maxLeaves }),
  ].join(" · ");

  const shareUrl = `${origin}${href("/long-weekends", lang)}${prefsToSearch(prefs)}`;
  const shareList = upcoming.length ? upcoming : windows;
  const line = (w: LongWeekend) =>
    `${fmtRangeShort(lang, w.start, w.end)}: ${leaveShort(lang, w)}` +
    (w.holidays.length ? ` – ${w.holidays.map((h) => holidayName(lang, h.name)).join(", ")}` : "");
  const shareText = [
    `🗓️ ${waBold(t(lang, "lw.shareTitle", { year }))}`,
    settingsLine,
    shareList
      .slice(0, 12)
      .map((w) => `• ${line(w)}`)
      .join("\n"),
    t(lang, "lw.shareOutro"),
  ].join("\n\n");
  const card = {
    title: t(lang, "lw.shareTitle", { year }),
    subtitle: [settingsLine, ...shareList.slice(0, 6).map(line)].join("\n"),
    badge: best ? `${t(lang, "lw.best")}: ${leaveShort(lang, best)}` : t(lang, "lw.countBadge", { n: windows.length }),
  };

  return (
    <div class="space-y-5">
      {/* ---------- controls ---------- */}
      <form
        class="space-y-4 rounded-2xl border border-orange-200 bg-white p-4 shadow-sm"
        onSubmit={(e) => e.preventDefault()}
        aria-label={t(lang, "lw.controls")}
      >
        <label class="block text-sm font-semibold">
          {t(lang, "lw.stateLabel")}
          <select
            class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-base font-normal"
            value={prefs.state}
            onChange={(e) => set("state", e.currentTarget.value as Prefs["state"])}
          >
            {LW_STATES.map((s) => (
              <option key={s} value={s}>
                {stateName(lang, s)}
              </option>
            ))}
          </select>
        </label>

        <Segmented
          legend={t(lang, "lw.weeklyOff")}
          name="lw-weekly-off"
          value={prefs.weeklyOff}
          options={WEEKLY_OFFS.map((w) => ({ value: w, label: t(lang, `lw.wo.${w}`) }))}
          onChange={(v) => set("weeklyOff", v)}
        />

        <Segmented
          legend={t(lang, "lw.maxLeaves")}
          hint={t(lang, "lw.maxLeavesHint")}
          name="lw-max-leaves"
          value={prefs.maxLeaves}
          options={Array.from({ length: MAX_LEAVES + 1 }, (_, n) => ({ value: n, label: String(n) }))}
          onChange={(v) => set("maxLeaves", v)}
        />

        <label class="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            class="mt-0.5 h-5 w-5 shrink-0 accent-[#c2410c]"
            checked={prefs.restricted}
            onChange={(e) => set("restricted", e.currentTarget.checked)}
          />
          <span>
            <span class="font-semibold">{t(lang, "lw.restricted")}</span>
            <span class="block text-muted">{t(lang, "lw.restrictedHint")}</span>
          </span>
        </label>
      </form>

      {/* ---------- summary ---------- */}
      <section class="rounded-2xl bg-brand-dark p-4 text-white" aria-live="polite">
        <p class="text-lg font-bold leading-snug">
          {t(lang, "lw.summary", { natural, hacks })}
        </p>
        {best && (
          <p class="mt-2 text-sm">
            <span class="font-semibold">⭐ {t(lang, "lw.best")}:</span> {leaveShort(lang, best)} ·{" "}
            {fmtRangeShort(lang, best.start, best.end)}
          </p>
        )}
        {next && today && (
          <p class="mt-1 text-sm">
            <span class="font-semibold">⏳ {t(lang, "lw.next")}:</span> {fmtRange(lang, next.start, next.end)} ·{" "}
            {countdown(lang, today, next)}
          </p>
        )}
      </section>

      {/* ---------- list ---------- */}
      <section aria-labelledby="lw-list-h" class="space-y-3">
        <div class="flex flex-wrap items-end justify-between gap-2">
          <h2 id="lw-list-h" class="text-xl font-bold">
            {t(lang, "lw.listTitle", { year })}
          </h2>
          <Legend lang={lang} />
        </div>
        {windows.length === 0 && (
          <p class="rounded-2xl border border-dashed border-stone-300 p-4 text-sm text-muted">{t(lang, "lw.empty")}</p>
        )}
        {upcoming.map((w) => (
          <WindowCard key={`${w.start}-${w.end}`} lang={lang} w={w} city={city} cities={cities} onCity={setCity} />
        ))}
        {past.length > 0 && (
          <details class="rounded-2xl border border-stone-200 p-3">
            <summary class="min-h-11 cursor-pointer py-2 text-sm font-semibold">
              {t(lang, "lw.past", { n: past.length })}
            </summary>
            <div class="mt-2 space-y-3">
              {past.map((w) => (
                <WindowCard key={`${w.start}-${w.end}`} lang={lang} w={w} cities={cities} past onCity={setCity} />
              ))}
            </div>
          </details>
        )}
      </section>

      {/* ---------- share ---------- */}
      <section class="rounded-2xl border border-stone-200 bg-white p-4" aria-labelledby="lw-share-h">
        <h2 id="lw-share-h" class="text-lg font-bold">
          {t(lang, "lw.shareHeading")}
        </h2>
        <p class="mb-3 mt-1 text-sm text-muted">{t(lang, "lw.shareHint")}</p>
        <ShareBar lang={lang} title={t(lang, "lw.shareTitle", { year })} text={shareText} url={shareUrl} card={card} />
      </section>
    </div>
  );
}

function countdown(lang: Lang, today: string, w: LongWeekend): string {
  if (w.start <= today) return t(lang, "lw.onNow");
  const n = daysBetween(today, w.start);
  return n === 1 ? t(lang, "lw.tomorrow") : t(lang, "lw.inDays", { n });
}

/** Accessible segmented control (radio group styled as pills, 44 px tall). */
function Segmented<V extends string | number>(props: {
  legend: string;
  hint?: string;
  name: string;
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
}) {
  return (
    <fieldset>
      <legend class="text-sm font-semibold">
        {props.legend}
        {props.hint && <span class="ml-1 font-normal text-muted">({props.hint})</span>}
      </legend>
      <div class="mt-1 flex rounded-xl border border-stone-300 bg-stone-50 p-1">
        {props.options.map((o) => {
          const checked = o.value === props.value;
          return (
            <label
              key={String(o.value)}
              class={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg px-1 text-center text-sm leading-tight has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-sky ${
                checked ? "bg-brand-dark font-semibold text-white shadow-sm" : "text-ink hover:bg-white"
              }`}
            >
              <input
                type="radio"
                class="sr-only"
                name={props.name}
                value={String(o.value)}
                checked={checked}
                onChange={() => props.onChange(o.value)}
              />
              {o.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
