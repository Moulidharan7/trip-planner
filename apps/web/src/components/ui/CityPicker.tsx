/**
 * Searchable city picker (ARIA combobox) with "Use my location" → nearest city by haversine.
 * Matches names and aliases ("bangalore", "madras", "vizag"); metros are listed first.
 */
import { useMemo, useRef, useState } from "preact/hooks";
import { haversineKm } from "@kc/engine";
import type { City } from "@kc/schema";
import type { Tr } from "../../lib/format";

export interface CityPickerProps {
  t: Tr;
  cities: City[];
  value: string;
  onChange: (id: string) => void;
  id: string;
  label: string;
  /** Show an error under the field */
  error?: string;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").trim();

export default function CityPicker({ t, cities, value, onChange, id, label, error }: CityPickerProps) {
  const selected = cities.find((c) => c.id === value);
  const [text, setText] = useState<string | null>(null); // null = show selected name
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loc, setLoc] = useState<"" | "busy" | "error" | string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = norm(text ?? "");
    const sorted = [...cities].sort((a, b) => Number(b.metro) - Number(a.metro) || a.name.localeCompare(b.name));
    if (!q) return sorted;
    const score = (c: City) => {
      const names = [c.name, ...c.aliases].map(norm);
      if (names.some((n) => n.startsWith(q))) return 2;
      if (names.some((n) => n.includes(q))) return 1;
      return 0;
    };
    return sorted.filter((c) => score(c) > 0).sort((a, b) => score(b) - score(a));
  }, [text, cities]);

  function pick(c: City) {
    onChange(c.id);
    setText(null);
    setOpen(false);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && matches[active]) {
      e.preventDefault();
      pick(matches[active]!);
    } else if (e.key === "Escape") {
      setOpen(false);
      setText(null);
    }
  }

  function locate() {
    if (!("geolocation" in navigator)) return setLoc("error");
    setLoc("busy");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const me = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const nearest = [...cities].sort((a, b) => haversineKm(me, a) - haversineKm(me, b))[0];
        if (nearest) {
          pick(nearest);
          setLoc(t("finder.city.nearest", { city: nearest.name }));
        } else setLoc("error");
      },
      () => setLoc("error"),
      { timeout: 10000, maximumAge: 600000 },
    );
  }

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
        aria-activedescendant={open && matches[active] ? `${id}-opt-${matches[active]!.id}` : undefined}
        aria-invalid={!!error}
        autocomplete="off"
        placeholder={t("finder.city.placeholder")}
        class={`w-full min-h-12 rounded-xl border bg-white px-4 text-base ${error ? "border-red-600" : "border-stone-300"}`}
        value={text ?? selected?.name ?? ""}
        onFocus={(e) => {
          (e.currentTarget as HTMLInputElement).select();
          setOpen(true);
        }}
        onInput={(e) => {
          setText((e.currentTarget as HTMLInputElement).value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKey}
        onBlur={() => setTimeout(() => (setOpen(false), setText(null)), 150)}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          class="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-stone-200 bg-white shadow-lg"
        >
          {matches.length === 0 && <li class="px-4 py-3 text-sm text-muted">{t("finder.city.noMatch")}</li>}
          {matches.map((c, i) => (
            <li
              key={c.id}
              id={`${id}-opt-${c.id}`}
              role="option"
              aria-selected={c.id === value}
              class={`flex min-h-11 cursor-pointer items-center justify-between px-4 ${i === active ? "bg-orange-50" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(c)}
            >
              <span>{c.name}</span>
              <span class="text-xs text-muted">{c.state}</span>
            </li>
          ))}
        </ul>
      )}
      <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sky underline-offset-2 hover:underline"
          onClick={locate}
          disabled={loc === "busy"}
        >
          <span aria-hidden="true">📍</span> {loc === "busy" ? t("finder.city.locating") : t("finder.city.useLocation")}
        </button>
        <span role="status" class="text-muted">
          {loc === "error" ? t("finder.city.locError") : loc !== "busy" ? loc : ""}
        </span>
      </div>
      {error && <p class="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}
