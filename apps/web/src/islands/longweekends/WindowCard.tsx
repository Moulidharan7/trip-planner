/** One long-weekend window: dates, day strip, leave badge, holidays and a "Find trips" action. */
import type { LongWeekend } from "@kc/schema";
import { useEffect, useRef, useState } from "preact/hooks";
import { t, type Lang } from "../../i18n";
import {
  addDays,
  fmtDate,
  fmtDay,
  fmtMonth,
  fmtRange,
  holidayName,
  leaveBadge,
  resultsHref,
  saveCity,
} from "./util";

export interface CityOption {
  id: string;
  name: string;
}

interface Props {
  lang: Lang;
  w: LongWeekend;
  city?: string;
  cities: CityOption[];
  past?: boolean;
  onCity: (id: string) => void;
}

type Kind = "holiday" | "leave" | "off";

export default function WindowCard({ lang, w, city, cities, past, onCity }: Props) {
  const [asking, setAsking] = useState(false);
  const hol = new Set(w.holidays.map((h) => h.date));
  const leave = new Set(w.leaveDates);
  const days = Array.from({ length: w.days }, (_, i) => addDays(w.start, i));
  const kindOf = (d: string): Kind => (hol.has(d) ? "holiday" : leave.has(d) ? "leave" : "off");
  const natural = w.leavesNeeded === 0;
  const monthLabel = fmtMonth(lang, w.start) + (w.start.slice(5, 7) !== w.end.slice(5, 7) ? ` – ${fmtMonth(lang, w.end)}` : "");

  const go = (id: string) => {
    saveCity(id);
    onCity(id);
    location.href = resultsHref(lang, id, w);
  };

  return (
    <article
      class={`rounded-2xl border border-stone-200 bg-white p-4 shadow-sm ${past ? "opacity-70" : ""}`}
      aria-label={fmtRange(lang, w.start, w.end)}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs font-bold uppercase tracking-wide text-brand-dark">{monthLabel}</p>
          <h3 class="mt-0.5 text-base font-bold leading-snug sm:text-lg">{fmtRange(lang, w.start, w.end)}</h3>
        </div>
        <div class="shrink-0 rounded-xl border border-orange-200 bg-paper px-3 py-1 text-center leading-tight">
          <span class="block text-2xl font-extrabold text-brand-dark">{w.days}</span>
          <span class="text-xs text-muted">{t(lang, "lw.daysOff")}</span>
        </div>
      </div>

      <p
        class={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-semibold ${
          natural ? "bg-green-100 text-green-900" : "bg-orange-100 text-orange-900"
        }`}
      >
        {leaveBadge(lang, w)}
      </p>

      <ol class="mt-3 flex flex-wrap gap-1" aria-label={t(lang, "lw.dayByDay")}>
        {days.map((d) => {
          const k = kindOf(d);
          return (
            <li
              key={d}
              class={`flex w-[1.95rem] flex-col items-center rounded-md py-0.5 text-center leading-tight ${CELL[k]}`}
              title={`${fmtDay(lang, d)} · ${t(lang, `lw.legend.${k}`)}`}
            >
              <span class="text-[10px] font-medium">{fmtDate(lang, d, { weekday: "narrow" })}</span>
              <span class="text-sm font-bold">{fmtDate(lang, d, { day: "numeric" })}</span>
              <span class="sr-only">{t(lang, `lw.legend.${k}`)}</span>
            </li>
          );
        })}
      </ol>

      <dl class="mt-3 space-y-1 text-sm">
        {w.holidays.length > 0 && (
          <div class="flex gap-2">
            <dt class="shrink-0" title={t(lang, "lw.holidays")}>
              <span aria-hidden="true">🎉</span>
              <span class="sr-only">{t(lang, "lw.holidays")}</span>
            </dt>
            <dd>
              {w.holidays.map((h, i) => (
                <span key={h.date}>
                  {i > 0 && " · "}
                  <strong class="font-semibold">{holidayName(lang, h.name)}</strong>{" "}
                  <span class="text-muted">({fmtDate(lang, h.date, { weekday: "short" })})</span>
                </span>
              ))}
            </dd>
          </div>
        )}
        {w.leaveDates.length > 0 && (
          <div class="flex gap-2">
            <dt class="shrink-0">
              <span aria-hidden="true">📝</span>
              <span class="sr-only">{t(lang, "lw.leaveOn")}</span>
            </dt>
            <dd>
              <span class="text-muted">{t(lang, "lw.leaveOn")}:</span>{" "}
              {w.leaveDates.map((d) => fmtDay(lang, d)).join(", ")}
            </dd>
          </div>
        )}
      </dl>

      {!past &&
        (city ? (
          <a
            class="mt-3 flex min-h-11 items-center justify-center rounded-full bg-brand-dark px-4 text-sm font-semibold text-white hover:bg-brand"
            href={resultsHref(lang, city, w)}
          >
            {t(lang, "lw.findTrips", { days: w.days })} →
          </a>
        ) : asking ? (
          <CityPicker lang={lang} cities={cities} onPick={go} />
        ) : (
          <button
            type="button"
            class="mt-3 flex min-h-11 w-full items-center justify-center rounded-full bg-brand-dark px-4 text-sm font-semibold text-white hover:bg-brand"
            onClick={() => setAsking(true)}
          >
            {t(lang, "lw.findTrips", { days: w.days })} →
          </button>
        ))}
    </article>
  );
}

function CityPicker({ lang, cities, onPick }: { lang: Lang; cities: CityOption[]; onPick: (id: string) => void }) {
  const ref = useRef<HTMLSelectElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <label class="mt-3 block text-sm font-semibold">
      {t(lang, "lw.pickCity")}
      <select
        ref={ref}
        class="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-base"
        onChange={(e) => {
          const id = e.currentTarget.value;
          if (id) onPick(id);
        }}
      >
        <option value="">{t(lang, "lw.chooseCity")}</option>
        {cities.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const CELL: Record<Kind, string> = {
  holiday: "bg-brand-dark text-white",
  off: "bg-amber-100 text-amber-950",
  leave: "border-2 border-dashed border-sky bg-white text-sky",
};

/** Colour legend for the day strip. */
export function Legend({ lang }: { lang: Lang }) {
  return (
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-hidden="true">
      {(["holiday", "off", "leave"] as Kind[]).map((k) => (
        <li key={k} class="inline-flex items-center gap-1.5">
          <span class={`inline-block h-3.5 w-3.5 rounded ${CELL[k]}`} />
          {t(lang, `lw.legend.${k}`)}
        </li>
      ))}
    </ul>
  );
}
