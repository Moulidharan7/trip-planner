/**
 * Layout for the Weekend Map, shared by the SVG component and the canvas share image:
 * view box, projected outline, dots (colour = travel band, size = score), origin star and
 * non-overlapping labels for the top places. Pure – no DOM.
 */
import { fitProjection, INDIA_BBOX, outlinePath, starPath, type BBox, type OutlineGeoJSON } from "./geo";
import type { TravelBand, WeekendMapProps } from "./WeekendMap";

export const BAND_ORDER: readonly TravelBand[] = ["4h", "8h", "overnight", "flight", "far"];

/** Band colours – checked with a colour-vision-deficiency validator against the land colour
 * (blue/orange/purple/crimson pass protan/deutan/tritan separation and 3:1 contrast; "far" is neutral grey).
 * Flight crimson: worst simulated ΔE vs the others ≈ 24 (tritan, vs orange) – above the weakest existing pair. */
export const BAND_COLORS: Record<TravelBand, string> = {
  "4h": "#1c7ed6",
  "8h": "#e8590c",
  overnight: "#9c36b5",
  flight: "#a61e4d",
  far: "#868e96",
};

export const MAP_COLORS = {
  paper: "#f8f5ef", // = --color-paper in global.css
  land: "#f2ece2",
  border: "#8c837c",
  ink: "#1c1917",
  muted: "#57534e",
  focus: "#1971c2",
};

export const MAP_FONT = '"Noto Sans", "Noto Sans Devanagari", "Noto Sans Tamil", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export interface SceneDot {
  id: string;
  name: string;
  band: TravelBand;
  color: string;
  x: number;
  y: number;
  r: number;
}
export interface SceneLabel {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  size: number;
  bold: boolean;
}
export interface Scene {
  width: number;
  height: number;
  outlineD: string;
  origin: { x: number; y: number; starD: string };
  /** Sorted by score ascending, so the best matches are drawn on top. */
  dots: SceneDot[];
  labels: SceneLabel[];
}

export interface SceneOptions {
  width: number;
  height: number;
  /** Size multiplier for dots, star and text (1 = a 360-px-wide map). */
  unit?: number;
  /** How many of the best places get a label. */
  maxLabels?: number;
}

type Origin = WeekendMapProps["origin"];
type Pt = WeekendMapProps["points"][number];

/** Area to show: origin + all points with some margin, at least ~9° tall, at most all of India. */
export function viewBBox(origin: Origin, points: Pt[]): BBox {
  const lngs = [origin.lng, ...points.map((p) => p.lng)];
  const lats = [origin.lat, ...points.map((p) => p.lat)];
  let west = Math.min(...lngs), east = Math.max(...lngs), south = Math.min(...lats), north = Math.max(...lats);
  const minSpan = 9;
  const padLat = Math.max((north - south) * 0.12, (minSpan - (north - south)) / 2, 0.8);
  const padLng = Math.max((east - west) * 0.12, (minSpan - (east - west)) / 2, 0.8);
  west -= padLng; east += padLng; south -= padLat; north += padLat;
  const full = INDIA_BBOX;
  // mostly all of India anyway → show the whole country (nicer shape, recognisable in a share image)
  if (east - west > 0.7 * (full.east - full.west) || north - south > 0.7 * (full.north - full.south)) return full;
  return { west, east, south, north };
}

/** A good SVG height for `bbox` at `width` (kept between 0.8× and 1.25× the width). */
export function sceneHeight(bbox: BBox, width: number): number {
  const k = Math.cos((((bbox.north + bbox.south) / 2) * Math.PI) / 180);
  const ratio = (bbox.north - bbox.south) / ((bbox.east - bbox.west) * k);
  return Math.round(width * Math.min(1.25, Math.max(0.8, ratio)));
}

interface Box { x0: number; y0: number; x1: number; y1: number }
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Rough text width – good enough to avoid label collisions. */
export const textWidth = (text: string, size: number) => text.length * size * 0.56;

export function buildScene(props: Pick<WeekendMapProps, "origin" | "points">, outline: OutlineGeoJSON | null, opts: SceneOptions): Scene {
  const { width, height } = opts;
  const u = opts.unit ?? 1;
  const bbox = viewBBox(props.origin, props.points);
  const { project } = fitProjection(bbox, width, height, 8 * u);

  const dots: SceneDot[] = [...props.points]
    .sort((a, b) => a.score - b.score)
    .map((p) => {
      const [x, y] = project(p.lng, p.lat);
      const s = Math.max(0, Math.min(100, p.score));
      return { id: p.id, name: p.name, band: p.band, color: BAND_COLORS[p.band] ?? BAND_COLORS.far, x, y, r: (4 + (s / 100) * 5) * u };
    });

  const [ox, oy] = project(props.origin.lng, props.origin.lat);
  const starR = 9 * u;

  // --- labels: origin first (bold), then the best places, skipping any that would collide ---
  const placed: Box[] = [{ x0: ox - starR, y0: oy - starR, x1: ox + starR, y1: oy + starR }];
  const dotBoxes = dots.map((d) => ({ id: d.id, box: { x0: d.x - d.r, y0: d.y - d.r, x1: d.x + d.r, y1: d.y + d.r } }));
  const labels: SceneLabel[] = [];
  const inside = (b: Box) => b.x0 >= 2 * u && b.x1 <= width - 2 * u && b.y0 >= 2 * u && b.y1 <= height - 2 * u;

  const tryPlace = (text: string, x: number, y: number, r: number, size: number, bold: boolean, ownId?: string, overDots = false): boolean => {
    const w = textWidth(text, size) * (bold ? 1.08 : 1);
    const gap = 3 * u;
    const candidates: [number, number, SceneLabel["anchor"]][] = [
      [x + r + gap, y + size * 0.35, "start"],
      [x - r - gap, y + size * 0.35, "end"],
      [x, y - r - gap, "middle"],
      [x, y + r + gap + size * 0.8, "middle"],
    ];
    for (const [lx, ly, anchor] of candidates) {
      const x0 = anchor === "start" ? lx : anchor === "end" ? lx - w : lx - w / 2;
      const box = { x0, y0: ly - size * 0.85, x1: x0 + w, y1: ly + size * 0.25 };
      if (!inside(box) || placed.some((p) => overlaps(p, box))) continue;
      if (!overDots && dotBoxes.some((d) => d.id !== ownId && overlaps(d.box, box))) continue;
      placed.push(box);
      labels.push({ text, x: lx, y: ly, anchor, size, bold });
      return true;
    }
    return false;
  };

  // the origin always gets a label – over dots if needed (the text has a halo)
  if (!tryPlace(props.origin.name, ox, oy, starR, 13 * u, true)) tryPlace(props.origin.name, ox, oy, starR, 13 * u, true, undefined, true);
  const best = [...dots].sort((a, b) => b.r - a.r).slice(0, opts.maxLabels ?? 8);
  for (const d of best) {
    tryPlace(d.name, d.x, d.y, d.r, 11.5 * u, false, d.id);
    // labelled dots block later labels too
    placed.push({ x0: d.x - d.r, y0: d.y - d.r, x1: d.x + d.r, y1: d.y + d.r });
  }

  return {
    width,
    height,
    outlineD: outline ? outlinePath(outline, project) : "",
    origin: { x: ox, y: oy, starD: starPath(ox, oy, starR) },
    dots,
    labels,
  };
}
