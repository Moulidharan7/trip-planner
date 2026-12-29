/**
 * Draws the Weekend Map onto a canvas for the share image (default 1080×1350, Instagram portrait):
 * title "Weekend Map of <city>", the map (same layout as the SVG), legend and footer.
 */
import { t } from "../../i18n";
import { loadOutline, starPath, type OutlineGeoJSON } from "./geo";
import { BAND_COLORS, BAND_ORDER, buildScene, MAP_COLORS, MAP_FONT } from "./weekendScene";
import type { TravelBand, WeekendMapProps } from "./WeekendMap";

export interface DrawWeekendMapOptions {
  /** Canvas size in px (default 1080×1350). The canvas element should already have this size. */
  width?: number;
  height?: number;
  /** Override the title (default: "Weekend Map of <city>" in props.lang). */
  title?: string;
  /** Small text at the bottom, e.g. the site URL (default: app name). */
  footer?: string;
  /** Pass the outline if you already have it; otherwise it is fetched (cached). */
  outline?: OutlineGeoJSON | null;
}

/**
 * Draws the map on `ctx`. Async because it may need to fetch the outline and wait for web fonts;
 * if the outline can't be loaded (offline, first visit) the dots are still drawn.
 */
export async function drawWeekendMap(
  ctx: CanvasRenderingContext2D,
  props: Pick<WeekendMapProps, "lang" | "origin" | "points">,
  opts: DrawWeekendMapOptions = {},
): Promise<void> {
  const W = opts.width ?? 1080;
  const H = opts.height ?? 1350;
  const u = W / 1080;
  const { lang, origin, points } = props;
  const outline = opts.outline !== undefined ? opts.outline : await loadOutline().catch(() => null);
  if (typeof document !== "undefined" && document.fonts?.ready) await document.fonts.ready;

  const font = (size: number, weight = 400) => `${weight} ${Math.round(size)}px ${MAP_FONT}`;
  const fitText = (text: string, size: number, weight: number, maxW: number) => {
    let s = size;
    ctx.font = font(s, weight);
    while (s > 16 * u && ctx.measureText(text).width > maxW) ctx.font = font((s -= 2 * u), weight);
  };

  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = MAP_COLORS.paper;
  ctx.fillRect(0, 0, W, H);

  // header
  const margin = 60 * u;
  ctx.fillStyle = MAP_COLORS.ink;
  ctx.textAlign = "left";
  const title = opts.title ?? t(lang, "map.weekend.title", { city: origin.name });
  fitText(title, 66 * u, 800, W - 2 * margin);
  ctx.fillText(title, margin, 125 * u);
  const subtitle = t(lang, "map.weekend.legend", { city: origin.name });
  ctx.fillStyle = MAP_COLORS.muted;
  fitText(subtitle, 34 * u, 400, W - 2 * margin);
  ctx.fillText(subtitle, margin, 180 * u);

  // map
  const mx = 40 * u, my = 215 * u, mw = W - 80 * u, mh = H - my - 235 * u;
  const scene = buildScene({ origin, points }, outline, { width: mw, height: mh, unit: (mw / 360) * 0.85, maxLabels: 10 });
  ctx.save();
  ctx.translate(mx, my);
  ctx.beginPath();
  ctx.rect(0, 0, mw, mh);
  ctx.clip();
  if (scene.outlineD && typeof Path2D !== "undefined") {
    const p = new Path2D(scene.outlineD);
    ctx.fillStyle = MAP_COLORS.land;
    ctx.fill(p);
    ctx.strokeStyle = MAP_COLORS.border;
    ctx.lineWidth = 2.5 * u;
    ctx.lineJoin = "round";
    ctx.stroke(p);
  }
  for (const d of scene.dots) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = d.color;
    ctx.fill();
    ctx.lineWidth = 3.5 * u;
    ctx.strokeStyle = MAP_COLORS.paper;
    ctx.stroke();
  }
  if (typeof Path2D !== "undefined") {
    const star = new Path2D(scene.origin.starD);
    ctx.fillStyle = MAP_COLORS.ink;
    ctx.fill(star);
    ctx.lineWidth = 3.5 * u;
    ctx.strokeStyle = MAP_COLORS.paper;
    ctx.stroke(star);
  }
  for (const l of scene.labels) {
    ctx.font = font(l.size, l.bold ? 700 : 600);
    ctx.textAlign = l.anchor === "middle" ? "center" : l.anchor === "end" ? "right" : "left";
    ctx.lineWidth = 7 * u;
    ctx.lineJoin = "round";
    ctx.strokeStyle = MAP_COLORS.paper;
    ctx.strokeText(l.text, l.x, l.y);
    ctx.fillStyle = MAP_COLORS.ink;
    ctx.fillText(l.text, l.x, l.y);
  }
  ctx.restore();

  // legend: origin star + the bands that occur, in a 3-column grid
  const items: { label: string; band?: TravelBand }[] = [
    { label: origin.name },
    ...BAND_ORDER.filter((b) => points.some((p) => p.band === b)).map((b) => ({ label: t(lang, `map.band.${b}`), band: b })),
  ];
  ctx.textAlign = "left";
  const colW = (W - 2 * margin) / 3;
  items.forEach((it, i) => {
    const x = margin + (i % 3) * colW;
    const y = H - 175 * u + Math.floor(i / 3) * 56 * u;
    if (it.band) {
      ctx.beginPath();
      ctx.arc(x + 14 * u, y - 11 * u, 14 * u, 0, Math.PI * 2);
      ctx.fillStyle = BAND_COLORS[it.band];
      ctx.fill();
    } else if (typeof Path2D !== "undefined") {
      ctx.fillStyle = MAP_COLORS.ink;
      ctx.fill(new Path2D(starPath(x + 14 * u, y - 11 * u, 17 * u)));
    }
    ctx.fillStyle = MAP_COLORS.ink;
    fitText(it.label, 32 * u, 600, colW - 50 * u);
    ctx.fillText(it.label, x + 40 * u, y);
  });

  // footer
  ctx.fillStyle = MAP_COLORS.muted;
  ctx.font = font(28 * u, 600);
  ctx.fillText(opts.footer ?? t(lang, "app.name"), margin, H - 45 * u);
  ctx.restore();
}
