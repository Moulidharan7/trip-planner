/**
 * CONTRACT (owned by the map worker): "Weekend Map" – India outline (SVG, no tiles) with the origin city
 * and destination dots coloured by travel band. Works offline, screenshot-friendly.
 */
import { useEffect, useMemo, useState } from "preact/hooks";
import { useT } from "../../i18n";
import { loadOutline, type OutlineGeoJSON } from "./geo";
import { BAND_COLORS, BAND_ORDER, buildScene, MAP_COLORS, MAP_FONT, sceneHeight, viewBBox } from "./weekendScene";

export { drawWeekendMap, type DrawWeekendMapOptions } from "./weekendCanvas";

/** Map colour band: by road/train hours, or "flight" when the best option is a flight. */
export type TravelBand = "4h" | "8h" | "overnight" | "flight" | "far";
export interface WeekendMapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  band: TravelBand;
  score: number; // 0–100, bigger dot = better match
}
export interface WeekendMapProps {
  lang: "en" | "hi" | "ta";
  origin: { name: string; lat: number; lng: number };
  points: WeekendMapPoint[];
  /** Called when a dot is tapped. */
  onSelect?: (id: string) => void;
}

const WIDTH = 360;

export default function WeekendMap(props: WeekendMapProps) {
  const { lang, origin, points, onSelect } = props;
  const t = useT(lang);
  const [outline, setOutline] = useState<OutlineGeoJSON | null>(null);

  useEffect(() => {
    let alive = true;
    loadOutline()
      .then((o) => alive && setOutline(o))
      .catch(() => {}); // dots still render without the outline
    return () => {
      alive = false;
    };
  }, []);

  const scene = useMemo(() => {
    const height = sceneHeight(viewBBox(origin, points), WIDTH);
    return buildScene({ origin, points }, outline, { width: WIDTH, height });
  }, [outline, origin, points]);

  const counts = useMemo(() => {
    const c: Record<TravelBand, number> = { "4h": 0, "8h": 0, overnight: 0, flight: 0, far: 0 };
    for (const p of points) c[p.band]++;
    return c;
  }, [points]);

  const bandLabel = (b: TravelBand) => t(`map.band.${b}`);
  const activate = (id: string) => onSelect?.(id);

  return (
    <figure class="overflow-hidden rounded-xl border border-stone-200 bg-paper">
      <svg
        viewBox={`0 0 ${scene.width} ${scene.height}`}
        class="block h-auto w-full select-none"
        role="group"
        aria-label={t("map.weekend.aria", { city: origin.name })}
        style={{ fontFamily: MAP_FONT }}
      >
        {scene.outlineD && (
          <path d={scene.outlineD} fill={MAP_COLORS.land} stroke={MAP_COLORS.border} stroke-width={1} stroke-linejoin="round" />
        )}
        {scene.dots.map((d) => {
          const label = t("map.dot", { name: d.name, band: bandLabel(d.band) });
          const interactive = !!onSelect;
          return (
            <g
              key={d.id}
              class={interactive ? "group cursor-pointer outline-none" : undefined}
              role={interactive ? "button" : "img"}
              tabIndex={interactive ? 0 : undefined}
              aria-label={label}
              onClick={interactive ? () => activate(d.id) : undefined}
              onKeyDown={
                interactive
                  ? (e: KeyboardEvent) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        activate(d.id);
                      }
                    }
                  : undefined
              }
            >
              <title>{label}</title>
              {/* bigger invisible hit area than the visible dot */}
              {interactive && <circle cx={d.x} cy={d.y} r={Math.max(d.r + 6, 13)} fill="transparent" />}
              <circle
                cx={d.x}
                cy={d.y}
                r={d.r + 3.5}
                fill="none"
                stroke={MAP_COLORS.focus}
                stroke-width={2.5}
                class="opacity-0 group-hover:opacity-60 group-focus-visible:opacity-100"
              />
              <circle cx={d.x} cy={d.y} r={d.r} fill={d.color} stroke={MAP_COLORS.paper} stroke-width={1.5} />
            </g>
          );
        })}
        <path d={scene.origin.starD} fill={MAP_COLORS.ink} stroke={MAP_COLORS.paper} stroke-width={1.5} stroke-linejoin="round">
          <title>{t("map.origin", { city: origin.name })}</title>
        </path>
        <g aria-hidden="true" pointer-events="none">
          {scene.labels.map((l) => (
            <text
              key={l.text}
              x={l.x}
              y={l.y}
              text-anchor={l.anchor}
              font-size={l.size}
              font-weight={l.bold ? 700 : 600}
              fill={MAP_COLORS.ink}
              stroke={MAP_COLORS.paper}
              stroke-width={3}
              stroke-linejoin="round"
              paint-order="stroke"
            >
              {l.text}
            </text>
          ))}
        </g>
      </svg>
      <figcaption class="border-t border-stone-200 px-3 py-2 text-xs text-muted">
        <p class="mb-1">{t("map.weekend.legend", { city: origin.name })}</p>
        {points.length === 0 ? (
          <p>{t("map.weekend.empty")}</p>
        ) : (
          <ul class="flex flex-wrap gap-x-4 gap-y-1">
            <li class="flex items-center gap-1.5 text-ink">
              <svg width="12" height="12" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 1l2.6 6 6.4.5-4.9 4.2 1.5 6.3L10 14.6 4.4 18l1.5-6.3L1 7.5 7.4 7z" fill={MAP_COLORS.ink} />
              </svg>
              {origin.name}
            </li>
            {BAND_ORDER.filter((b) => counts[b] > 0).map((b) => (
              <li key={b} class="flex items-center gap-1.5 text-ink">
                <span class="inline-block h-3 w-3 rounded-full" style={{ background: BAND_COLORS[b] }} aria-hidden="true" />
                {bandLabel(b)} <span class="text-muted">({counts[b]})</span>
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}
