/**
 * Shared geometry helpers for the map components: loading the official India outline and a simple
 * equirectangular projection (with cos(lat) correction) used by the SVG and canvas maps.
 */

/** Official outline of India (datameet, CC0) incl. Jammu & Kashmir, Ladakh (incl. PoK, Gilgit-Baltistan,
 * Aksai Chin) and Arunachal Pradesh – the only national border we ever draw. */
export const OUTLINE_URL = "/geo/india-outline.json";
/** Same outline with ~200 m detail (289 KB) for the interactive map at zoom ≥ 8 – see simplify-outline.mjs. */
export const DETAIL_OUTLINE_URL = "/geo/india-outline-detail.geojson";

type Position = [number, number];
type PolygonCoords = Position[][];

export interface OutlineFeature {
  type: "Feature";
  properties: Record<string, unknown>;
  geometry: { type: "Polygon"; coordinates: PolygonCoords } | { type: "MultiPolygon"; coordinates: PolygonCoords[] };
}
export interface OutlineGeoJSON {
  type: "FeatureCollection";
  features: OutlineFeature[];
}

/** Bounding box of the outline (lng/lat degrees). */
export const INDIA_BBOX: BBox = { west: 68.1, east: 97.4, south: 6.7, north: 37.1 };

export interface BBox {
  west: number;
  east: number;
  south: number;
  north: number;
}

let outlineCache: Promise<OutlineGeoJSON> | undefined;

/** Fetches the outline once per page (the service worker also precaches it for offline use). */
export function loadOutline(): Promise<OutlineGeoJSON> {
  outlineCache ??= fetch(OUTLINE_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`outline: HTTP ${r.status}`);
      return r.json() as Promise<OutlineGeoJSON>;
    })
    .catch((e: unknown) => {
      outlineCache = undefined; // allow a retry later (e.g. after reconnecting)
      throw e;
    });
  return outlineCache;
}

let detailCache: Promise<OutlineGeoJSON> | undefined;

/** Detailed outline for MapLibre; falls back to the simple outline if it can't be loaded. */
export function loadDetailedOutline(): Promise<OutlineGeoJSON> {
  detailCache ??= fetch(DETAIL_OUTLINE_URL)
    .then((r) => (r.ok ? (r.json() as Promise<OutlineGeoJSON>) : Promise.reject(new Error(`outline: HTTP ${r.status}`))))
    .catch(() => {
      detailCache = undefined;
      return loadOutline();
    });
  return detailCache;
}

/** All polygons of the outline as plain coordinate arrays. */
export function outlinePolygons(outline: OutlineGeoJSON): PolygonCoords[] {
  return outline.features.flatMap((f) =>
    f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates],
  );
}

export type Project = (lng: number, lat: number) => [number, number];

export interface Fit {
  project: Project;
  /** Pixels per degree of latitude. */
  scale: number;
}

/**
 * Fits `bbox` into a width×height box (with padding) using an equirectangular projection corrected by
 * cos(centre latitude), so shapes look right at India's latitudes. The bbox is centred.
 */
export function fitProjection(bbox: BBox, width: number, height: number, pad = 0): Fit {
  const k = Math.cos((((bbox.north + bbox.south) / 2) * Math.PI) / 180);
  const dx = (bbox.east - bbox.west) * k;
  const dy = bbox.north - bbox.south;
  const scale = Math.min((width - 2 * pad) / dx, (height - 2 * pad) / dy);
  const ox = (width - dx * scale) / 2;
  const oy = (height - dy * scale) / 2;
  return {
    scale,
    project: (lng, lat) => [ox + (lng - bbox.west) * k * scale, oy + (bbox.north - lat) * scale],
  };
}

/** SVG path data for the outline (also usable with `new Path2D(d)` on a canvas). */
export function outlinePath(outline: OutlineGeoJSON, project: Project): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = "";
  for (const poly of outlinePolygons(outline)) {
    for (const ring of poly) {
      ring.forEach(([lng, lat], i) => {
        const [x, y] = project(lng, lat);
        d += `${i ? "L" : "M"}${r(x)} ${r(y)}`;
      });
      d += "Z";
    }
  }
  return d;
}

/** Path data for a 5-pointed star centred at (cx, cy) – used for the origin city. */
export function starPath(cx: number, cy: number, outer: number, inner = outer * 0.45): string {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? inner : outer;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    d += `${i ? "L" : "M"}${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`;
  }
  return d + "Z";
}
