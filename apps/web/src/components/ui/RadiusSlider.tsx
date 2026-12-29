/**
 * "How far can you go?" – a swipeable distance range (50 km steps up to RADIUS_MAX, then "Any distance").
 * Shows a live count of destinations within range of the start point (bundle loaded lazily, cached).
 */
import { useEffect, useState } from "preact/hooks";
import { haversineKm } from "@kc/engine";
import type { Destination } from "@kc/schema";
import { loadBundle } from "../../lib/client";
import { RADIUS_MAX, RADIUS_STEP } from "../../lib/query";

type Tr = (key: string, params?: Record<string, string | number>) => string;

export interface RadiusSliderProps {
  t: Tr;
  /** km, or undefined = any distance */
  value: number | undefined;
  onChange: (km: number | undefined) => void;
  /** start point (town / GPS / city centre); no count without it */
  origin?: { lat: number; lng: number };
}

const ANY = RADIUS_MAX + RADIUS_STEP;

export default function RadiusSlider({ t, value, onChange, origin }: RadiusSliderProps) {
  const [dests, setDests] = useState<Destination[] | null>(null);
  const pos = value ?? ANY;

  // load the (precached) bundle once a start point is known, so the count can show
  useEffect(() => {
    if (!origin || dests) return;
    let live = true;
    loadBundle()
      .then((b) => live && setDests(b.destinations))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [origin?.lat, origin?.lng]);

  const label = value ? t("finder.radius.within", { km: value }) : t("finder.radius.any");
  const count = origin && dests && value ? dests.filter((d) => haversineKm(origin, d) <= value).length : undefined;
  const pct = ((pos - RADIUS_STEP) / (ANY - RADIUS_STEP)) * 100;

  return (
    <div class="mt-4 border-t border-stone-100 pt-4">
      <div class="flex items-baseline justify-between gap-3">
        <label for="finder-radius" class="text-sm font-medium">
          {t("finder.radius.label")}
        </label>
        <output for="finder-radius" class="rounded-full bg-brand/10 px-3 py-1 text-sm font-semibold text-brand">
          {label}
        </output>
      </div>
      <input
        id="finder-radius"
        type="range"
        class="radius-range mt-3 w-full"
        min={RADIUS_STEP}
        max={ANY}
        step={RADIUS_STEP}
        value={pos}
        aria-valuetext={label}
        style={{ "--fill": `${pct}%` }}
        onInput={(e) => {
          const n = Number((e.currentTarget as HTMLInputElement).value);
          onChange(n > RADIUS_MAX ? undefined : n);
        }}
      />
      <div class="mt-1 flex justify-between text-xs text-muted" aria-hidden="true">
        <span>{RADIUS_STEP} km</span>
        <span>{t("finder.radius.anyShort")}</span>
      </div>
      <p role="status" aria-live="polite" class="mt-2 text-sm text-muted">
        {count === undefined
          ? t("finder.radius.hint")
          : count === 0
            ? t("finder.radius.none")
            : t(count === 1 ? "finder.radius.countOne" : "finder.radius.count", { n: count, km: value! })}
      </p>
    </div>
  );
}
