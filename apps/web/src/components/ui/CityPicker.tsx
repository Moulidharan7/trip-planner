/**
 * Searchable start-point picker (ARIA combobox).
 * - Curated cities first (metros first; aliases like "bangalore", "madras", "vizag" match).
 * - From 2 typed characters, every Indian town / suburb from /data/places.json (fetched lazily, never on
 *   page load) is listed under the cities: "Anna Nagar · Ambattur, TN", "Hosur · TN".
 * - "Use my location": GPS rounded to 2 decimals (~1 km), labelled "📍 Near Whitefield, Bengaluru".
 * For towns and GPS the picker reports the nearest curated city id (engine fallback + airport) plus the
 * point (`OriginPlace`); for a curated city `place` is null.
 */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { haversineKm } from "@kc/engine";
import type { City } from "@kc/schema";
import type { Tr } from "../../lib/format";
import type { OriginPlace } from "../../lib/query";
import { areaName, inIndia, loadPlaces, nearestCity, nearestPlace, normName, placeContext, roundPoint, searchPlaces, type Place } from "../../lib/places";

export interface CityPickerProps {
  t: Tr;
  cities: City[];
  /** Curated city id ("" = none) */
  value: string;
  /** Town / GPS start point currently chosen (null/undefined = the plain curated city) */
  place?: OriginPlace | null;
  /** `id` = curated city (nearest one for a town/GPS); `place` = the town/GPS point, null for a curated city */
  onChange: (id: string, place: OriginPlace | null) => void;
  id: string;
  label: string;
  /** Show an error under the field */
  error?: string;
}

type Opt = { key: string; city: City; place?: undefined } | { key: string; place: Place; city?: undefined };

/** Max towns/suburbs listed under the matching cities. */
const MAX_PLACES = 30;
/** The town search (~17.7k names) waits for a short typing pause so cheap phones stay responsive. */
const TOWN_SEARCH_DELAY_MS = 120;

export default function CityPicker({ t, cities, value, place, onChange, id, label, error }: CityPickerProps) {
  const selected = cities.find((c) => c.id === value);
  const [text, setText] = useState<string | null>(null); // null = show the selected name
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loc, setLoc] = useState<"" | "busy" | { error: string }>("");
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [placesState, setPlacesState] = useState<"idle" | "loading" | "error">("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  // curated cities sorted once, with their normalised names + aliases precomputed for matching
  const sortedCities = useMemo(
    () =>
      [...cities]
        .sort((a, b) => Number(b.metro) - Number(a.metro) || a.name.localeCompare(b.name))
        .map((city) => ({ city, names: [city.name, ...city.aliases].map(normName) })),
    [cities],
  );
  // Town rows that duplicate a curated city are hidden: same name within 30 km ("Delhi" ≈ "Delhi NCR"),
  // or an alias within 3 km ("New Delhi"). Alias towns further out (Noida, Mohali, Thane) stay listed –
  // starting from the town itself gives better travel times.
  const cityByKey = useMemo(() => {
    const m = new Map<string, { city: City; km: number }>();
    for (const c of cities) for (const n of c.aliases) m.set(normName(n), { city: c, km: 3 });
    for (const c of cities) m.set(normName(c.name.replace(/\s*\(.*\)|\s+NCR$/g, "")), { city: c, km: 30 });
    return m;
  }, [cities]);

  const q = normName(text ?? "");
  // debounced query for the town search; the (small) curated city list still filters on every keystroke
  const [townQ, setTownQ] = useState("");
  useEffect(() => {
    if (q.length < 2 || q === townQ) return;
    const timer = setTimeout(() => setTownQ(q), TOWN_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [q, townQ]);
  const townHits = useMemo<Place[]>(() => {
    if (!places || townQ.length < 2) return [];
    return searchPlaces(townQ, places, MAX_PLACES + 10)
      .filter((p) => {
        const dup = p.kind === "t" ? cityByKey.get(p.key) : undefined;
        return !(dup && haversineKm(dup.city, p) < dup.km);
      })
      .slice(0, MAX_PLACES);
  }, [townQ, places, cityByKey]);

  const opts = useMemo<Opt[]>(() => {
    if (!q) return sortedCities.map(({ city }) => ({ key: city.id, city }));
    const score = (names: string[]) => (names.some((n) => n.startsWith(q)) ? 2 : names.some((n) => n.includes(q)) ? 1 : 0);
    const out: Opt[] = sortedCities
      .map((c) => ({ city: c.city, s: score(c.names) }))
      .filter((c) => c.s > 0)
      .sort((a, b) => b.s - a.s)
      .map(({ city }) => ({ key: city.id, city }));
    if (q.length >= 2) {
      // while the debounced search catches up, keep only the previous hits that still match
      const hits = townQ === q ? townHits : townHits.filter((p) => p.key.includes(q));
      hits.forEach((p, i) => out.push({ key: `p${i}`, place: p }));
    }
    return out;
  }, [q, sortedCities, townQ, townHits]);
  const firstPlace = opts.findIndex((o) => o.place);
  /** Town search not yet run for the current text – don't flash "No match" in the meantime. */
  const townPending = !!places && q.length >= 2 && townQ !== q;

  function ensurePlaces() {
    if (places || placesState === "loading") return;
    setPlacesState("loading");
    loadPlaces()
      .then((list) => {
        setPlaces(list);
        setPlacesState("idle");
      })
      .catch(() => setPlacesState("error"));
  }

  function close() {
    setText(null);
    setOpen(false);
  }

  function pick(o: Opt) {
    if (o.city) onChange(o.city.id, null);
    else {
      const near = nearestCity(o.place, cities);
      if (near) onChange(near.id, { label: o.place.name, lat: o.place.lat, lng: o.place.lng, me: false });
    }
    setLoc("");
    close();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, opts.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && opts[active]) {
      e.preventDefault();
      pick(opts[active]!);
    } else if (e.key === "Escape") {
      close();
    }
  }

  function locate() {
    if (!("geolocation" in navigator)) return setLoc({ error: "finder.city.locUnsupported" });
    setLoc("busy");
    // fetch the town list while the browser asks for permission; fall back to the city name if it fails
    const list = loadPlaces().catch(() => null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        // never keep the exact position: ~1 km is enough for travel times and safe to share
        const pt = roundPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 2);
        if (!inIndia(pt.lat, pt.lng)) return setLoc({ error: "finder.city.locOutside" });
        const city = nearestCity(pt, cities);
        if (!city) return setLoc({ error: "finder.city.locError" });
        const all = await list;
        if (all) setPlaces(all);
        const near = all && nearestPlace(pt, all);
        onChange(city.id, { ...pt, label: near ? areaName(near) : city.name, me: true });
        setLoc("");
        close();
      },
      (err) =>
        setLoc({ error: err.code === 1 ? "finder.city.locDenied" : err.code === 3 ? "finder.city.locTimeout" : "finder.city.locError" }),
      { timeout: 15000, maximumAge: 600000 },
    );
  }

  const shown = place
    ? place.me
      ? t("finder.city.near", { place: place.label || selected?.name || "" })
      : place.label || selected?.name || ""
    : selected?.name ?? "";
  const isSelected = (o: Opt) =>
    o.city ? o.city.id === value && !place : !!place && !place.me && place.lat === o.place.lat && place.lng === o.place.lng;
  const optId = (o: Opt) => `${id}-opt-${o.key}`;
  const listId = `${id}-list`;
  return (
    <div class="relative">
      <label for={id} class="sr-only">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && opts[active] ? optId(opts[active]!) : undefined}
        aria-invalid={!!error}
        autocomplete="off"
        placeholder={t("finder.city.placeholder")}
        class={`w-full min-h-12 rounded-xl border bg-surface px-4 text-base shadow-xs placeholder:text-muted/80 ${error ? "border-red-600" : "border-line"}`}
        value={text ?? shown}
        onFocus={(e) => {
          (e.currentTarget as HTMLInputElement).select();
          setOpen(true);
        }}
        onInput={(e) => {
          const v = (e.currentTarget as HTMLInputElement).value;
          setText(v);
          setActive(0);
          setOpen(true);
          if (normName(v).length >= 2) ensurePlaces();
        }}
        onKeyDown={onKey}
        onBlur={() => setTimeout(close, 150)}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          class="absolute z-30 mt-1.5 max-h-72 w-full overflow-auto rounded-2xl border border-line bg-surface py-1 shadow-lg"
        >
          {opts.map((o, i) => [
            i === firstPlace && (
              <li key="towns-h" aria-hidden="true" class="mt-1 border-t border-line px-4 pb-1 pt-2.5 first:mt-0 first:border-t-0 text-[0.6875rem] font-bold uppercase tracking-[0.12em] text-brand">
                {t("finder.city.towns")}
              </li>
            ),
            <li
              key={o.key}
              id={optId(o)}
              role="option"
              aria-selected={isSelected(o)}
              class={`flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 ${i === active ? "bg-brand-50 text-brand-dark" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              <span class="min-w-0 font-medium [overflow-wrap:anywhere]">{o.city ? o.city.name : o.place.name}</span>
              <span class="shrink-0 text-right text-xs text-muted">{o.city ? o.city.state : placeContext(o.place)}</span>
            </li>,
          ])}
          {q.length >= 2 && placesState === "loading" && (
            <li aria-hidden="true" class="px-4 py-3 text-sm text-muted">
              {t("finder.city.loadingTowns")}
            </li>
          )}
          {q.length >= 2 && placesState === "error" && <li class="px-4 py-3 text-sm text-muted">{t("finder.city.townsError")}</li>}
          {opts.length === 0 && placesState !== "loading" && !townPending && <li class="px-4 py-3 text-sm text-muted">{t("finder.city.noMatch")}</li>}
        </ul>
      )}
      <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand-50 px-3.5 font-semibold text-brand-dark transition-colors hover:bg-brand-100 disabled:opacity-60"
          onClick={locate}
          disabled={loc === "busy"}
        >
          <span aria-hidden="true">📍</span> {loc === "busy" ? t("finder.city.locating") : t("finder.city.useLocation")}
        </button>
        <span role="status" class="text-muted">
          {typeof loc === "object" ? t(loc.error) : loc === "" && place?.me ? t("finder.city.privacy") : ""}
        </span>
      </div>
      {error && <p class="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}
