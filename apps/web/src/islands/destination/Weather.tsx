/**
 * Live 5-day weather for a destination (GET /api/weather, MET Norway via our Worker).
 * Renders nothing until data arrives and stays hidden when offline or when the API is down/slow –
 * the static page never depends on it. Hydrate with client:visible.
 */
import { useEffect, useState } from "preact/hooks";
import { makeT, type Dict, type Lang } from "../../lib/format";

export interface WeatherProps {
  lang: Lang;
  /** strings from pickStrings(lang, ["weather"]) */
  strings: Dict;
  lat: number;
  lng: number;
  /** sleeping altitude in metres – improves hill-station temperatures */
  alt?: number;
}

interface Day {
  date: string;
  min: number;
  max: number;
  rainMm: number;
  symbol: string;
}

/** Same value as in components/vote/api.ts (not imported, to keep this island tiny). */
const API_URL: string = import.meta.env.PUBLIC_API_URL ?? "";
const LOCALE: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", ta: "ta-IN" };

type Kind = "clear" | "fair" | "partlycloudy" | "cloudy" | "fog" | "showers" | "lightrain" | "rain" | "heavyrain" | "thunder" | "sleet" | "snow";
const ICON: Record<Kind, string> = {
  clear: "☀️",
  fair: "🌤️",
  partlycloudy: "⛅",
  cloudy: "☁️",
  fog: "🌫️",
  showers: "🌦️",
  lightrain: "🌦️",
  rain: "🌧️",
  heavyrain: "🌧️",
  thunder: "⛈️",
  sleet: "🌨️",
  snow: "❄️",
};

/** MET symbol code (without _day/_night) → one of our display kinds. */
export function symbolKind(symbol: string): Kind {
  const s = symbol.toLowerCase();
  if (s.includes("thunder")) return "thunder";
  if (s.includes("snow")) return "snow";
  if (s.includes("sleet")) return "sleet";
  if (s.includes("showers")) return "showers";
  if (s.includes("heavyrain")) return "heavyrain";
  if (s.includes("lightrain")) return "lightrain";
  if (s.includes("rain")) return "rain";
  if (s === "fog") return "fog";
  if (s === "cloudy") return "cloudy";
  if (s === "partlycloudy") return "partlycloudy";
  if (s === "fair") return "fair";
  return "clear";
}

const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const addDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export default function Weather({ lang, strings, lat, lng, alt }: WeatherProps) {
  const t = makeT(strings);
  const [days, setDays] = useState<Day[] | null>(null);

  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const altQ = alt !== undefined && alt >= 0 ? `&alt=${Math.round(alt)}` : "";
    fetch(`${API_URL}/api/weather?lat=${lat.toFixed(2)}&lng=${lng.toFixed(2)}${altQ}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { days?: Day[] } | null) => {
        if (Array.isArray(body?.days) && body.days.length > 0) setDays(body.days.slice(0, 5));
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [lat, lng, alt]);

  // empty anchor (not null): client:visible needs an element to observe before it hydrates
  if (!days) return <div aria-hidden="true" />;
  const today = istToday();
  const tomorrow = addDay(today);
  const weekday = new Intl.DateTimeFormat(LOCALE[lang], { weekday: "short", timeZone: "UTC" });
  const label = (date: string) =>
    date === today ? t("weather.today") : date === tomorrow ? t("weather.tomorrow") : weekday.format(new Date(`${date}T00:00:00Z`));

  return (
    <section aria-labelledby="weather-h" class="card mt-4 overflow-hidden">
      <h3 id="weather-h" class="flex items-center gap-2 px-4 pt-3.5 font-semibold">
        <span aria-hidden="true">🌡️</span>
        {t("weather.title")}
      </h3>
      <ul class="mt-2 grid grid-cols-5 divide-x divide-line border-y border-line bg-brand-50/40">
        {days.map((d) => {
          const kind = symbolKind(d.symbol);
          const rain = d.rainMm >= 0.5 ? Math.round(d.rainMm) || 1 : 0;
          return (
            <li key={d.date} class="flex flex-col items-center gap-0.5 px-1 py-3 text-center">
              <span class="text-xs font-semibold text-muted">{label(d.date)}</span>
              <span class="text-2xl leading-8" role="img" aria-label={t(`weather.sym.${kind}`)} title={t(`weather.sym.${kind}`)}>
                {ICON[kind]}
              </span>
              <span class="flex flex-col leading-tight tabular-nums" aria-hidden="true">
                <span class="text-sm font-bold">{d.max}°</span>
                <span class="text-xs font-medium text-muted">{d.min}°</span>
              </span>
              <span class="sr-only">{t("weather.highLow", { max: d.max, min: d.min })}</span>
              <span class={`text-[0.7rem] tabular-nums ${rain ? "font-semibold text-sky" : "text-muted"}`}>
                {rain ? `💧 ${t("weather.rain", { mm: rain })}` : t("weather.dry")}
              </span>
            </li>
          );
        })}
      </ul>
      <p class="px-4 pt-2 text-xs text-muted">{t("weather.hint")}</p>
      <p class="px-4 pb-1 text-xs text-muted">
        <a class="inline-flex min-h-11 items-center underline" href="https://api.met.no/" rel="noopener">
          {t("weather.credit")}
        </a>
      </p>
    </section>
  );
}
