import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { fitProjection, INDIA_BBOX, outlinePath, outlinePolygons, type OutlineGeoJSON } from "./geo";
import { isBoundaryLayer, KASHMIR_ZONE, OUTLINE_LAYER, OUTLINE_SOURCE, prepareStyle, STATE_BORDER_LAYER } from "./mapStyle";
import { BAND_COLORS, BAND_ORDER, buildScene, textWidth, viewBBox } from "./weekendScene";

const readOutline = (file: string) =>
  JSON.parse(readFileSync(new URL(`../../../public/geo/${file}`, import.meta.url), "utf8")) as OutlineGeoJSON;
const outline = readOutline("india-outline.json");
const detail = readOutline("india-outline-detail.geojson");

/** Even-odd point-in-polygon over all rings of the outline. */
function inIndia(lng: number, lat: number, o: OutlineGeoJSON = outline): boolean {
  let inside = false;
  for (const poly of outlinePolygons(o))
    for (const ring of poly)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
        if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
  return inside;
}

describe.each([
  ["simple", outline],
  ["detailed", detail],
])("official India outline (%s)", (_, o) => {
  it("includes all of Jammu & Kashmir, Ladakh and Arunachal Pradesh", () => {
    for (const [name, lng, lat] of [
      ["Srinagar", 74.8, 34.08],
      ["Leh", 77.58, 34.16],
      ["Muzaffarabad (PoK)", 73.47, 34.37],
      ["Gilgit", 74.31, 35.92],
      ["Hunza / Karimabad", 74.66, 36.32],
      ["Skardu", 75.63, 35.3],
      ["Aksai Chin", 79.3, 35.2],
      ["Shaksgam valley", 76.6, 36.0],
      ["Tawang", 91.86, 27.59],
      ["Anini", 95.9, 28.8],
      ["Kibithu", 96.95, 28.28],
      ["Indira Point", 93.85, 6.77],
    ] as const)
      expect(inIndia(lng, lat, o), name).toBe(true);
  });
  it("excludes neighbouring countries", () => {
    for (const [name, lng, lat] of [
      ["Lahore", 74.35, 31.55],
      ["Islamabad", 73.05, 33.68],
      ["Kathmandu", 85.32, 27.7],
      ["Thimphu", 89.64, 27.47],
      ["Dhaka", 90.41, 23.81],
      ["Lhasa", 91.1, 29.65],
      ["Colombo", 79.86, 6.93],
    ] as const)
      expect(inIndia(lng, lat, o), name).toBe(false);
  });
  it("reaches the northern tip (~37° N) and Arunachal's east (~97.4° E)", () => {
    const pts = outlinePolygons(o).flat(2);
    expect(Math.max(...pts.map((p) => p[1]))).toBeGreaterThan(37);
    expect(Math.max(...pts.map((p) => p[0]))).toBeGreaterThan(97.3);
  });
});

// The boundary/label layers of OpenFreeMap "liberty" (copied 29 Dec 2026) + one unrelated layer.
const liberty = {
  version: 8,
  sources: { openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#f8f4f0" } },
    { id: "road_minor", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: {} },
    {
      id: "boundary_3", type: "line", source: "openmaptiles", "source-layer": "boundary", minzoom: 5,
      filter: ["all", ["==", ["typeof", ["get", "admin_level"]], "number"], [">=", ["get", "admin_level"], 3], ["<=", ["get", "admin_level"], 6], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1], ["!", ["has", "claimed_by"]]],
      paint: { "line-color": "hsl(0,0%,70%)", "line-dasharray": [1, 1] },
    },
    {
      id: "boundary_2", type: "line", source: "openmaptiles", "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1], ["!", ["has", "claimed_by"]]],
      paint: { "line-color": "hsl(248,1%,41%)" },
    },
    {
      id: "boundary_disputed", type: "line", source: "openmaptiles", "source-layer": "boundary",
      filter: ["all", ["!=", ["get", "maritime"], 1], ["==", ["get", "disputed"], 1]],
      paint: { "line-dasharray": [1, 2] },
    },
    { id: "label_other", type: "symbol", source: "openmaptiles", "source-layer": "place", filter: ["match", ["get", "class"], ["city", "continent", "country", "state", "town", "village"], false, true] },
    { id: "label_state", type: "symbol", source: "openmaptiles", "source-layer": "place", filter: ["==", ["get", "class"], "state"] },
    { id: "label_country_1", type: "symbol", source: "openmaptiles", "source-layer": "place", filter: ["all", ["==", ["get", "class"], "country"], ["==", ["get", "rank"], 1]] },
  ],
} as unknown as StyleSpecification;

describe("prepareStyle", () => {
  const out = prepareStyle(liberty, outline, { tiles: ["https://t/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 });
  const byId = (id: string) => out.layers.find((l) => l.id === id) as LayerSpecification & { filter?: unknown };

  it("removes every OSM boundary layer (country, disputed, maritime)", () => {
    const boundary = out.layers.filter(isBoundaryLayer).map((l) => l.id);
    expect(boundary).toEqual([STATE_BORDER_LAYER]);
    for (const id of ["boundary_2", "boundary_disputed", "boundary_3"]) expect(byId(id)).toBeUndefined();
  });

  it("re-adds state borders only: admin ≥3, not disputed/maritime/claimed, inside India, outside the Kashmir zone", () => {
    const f = JSON.stringify(byId(STATE_BORDER_LAYER).filter);
    expect(f).toContain('[">=",["get","admin_level"],3]');
    expect(f).toContain('["!=",["get","disputed"],1]');
    expect(f).toContain('["!=",["get","maritime"],1]');
    expect(f).toContain('["!",["has","claimed_by"]]');
    expect(f).toContain('["within",{"type":"FeatureCollection"');
    expect(f).toContain(`["!",["within",${JSON.stringify(KASHMIR_ZONE)}]]`);
  });

  it("adds the official outline as a line layer from inline GeoJSON", () => {
    expect(out.sources[OUTLINE_SOURCE]).toMatchObject({ type: "geojson", data: outline });
    expect(byId(OUTLINE_LAYER)).toMatchObject({ type: "line", source: OUTLINE_SOURCE });
  });

  it("hides state labels in the Kashmir zone (except J&K and Ladakh), leaves other labels alone", () => {
    const f = JSON.stringify(byId("label_state").filter);
    expect(f).toContain('["!",["within"');
    expect(f).toContain("Ladakh");
    expect(byId("label_other").filter).toEqual((liberty.layers.find((l) => l.id === "label_other") as { filter?: unknown }).filter);
    expect(byId("road_minor")).toBeDefined();
  });

  it("uses our attribution and inlined tiles, without mutating the input", () => {
    expect(out.sources.openmaptiles).toMatchObject({ type: "vector", tiles: ["https://t/{z}/{x}/{y}.pbf"] });
    expect(JSON.stringify(out.sources.openmaptiles)).toContain("OpenStreetMap contributors");
    expect("url" in out.sources.openmaptiles!).toBe(false);
    expect(liberty.layers).toHaveLength(8);
    expect((liberty.sources.openmaptiles as { url?: string }).url).toBeDefined();
  });
});

describe("Weekend Map scene", () => {
  const origin = { name: "Bengaluru", lat: 12.97, lng: 77.59 };
  const points = [
    { id: "coorg", name: "Coorg", lat: 12.42, lng: 75.74, band: "4h" as const, score: 92 },
    { id: "ooty", name: "Ooty", lat: 11.41, lng: 76.7, band: "8h" as const, score: 80 },
    { id: "munnar", name: "Munnar", lat: 10.09, lng: 77.06, band: "overnight" as const, score: 60 },
    { id: "goa", name: "Goa", lat: 15.5, lng: 73.83, band: "far" as const, score: 20 },
  ];

  it("fits the points into the box and colours/sizes dots by band and score", () => {
    const s = buildScene({ origin, points }, outline, { width: 360, height: 400 });
    expect(s.dots.map((d) => d.id)).toEqual(["goa", "munnar", "ooty", "coorg"]); // best drawn last
    for (const d of s.dots) {
      expect(d.color).toBe(BAND_COLORS[d.band]);
      expect(d.x).toBeGreaterThan(0);
      expect(d.x).toBeLessThan(360);
      expect(d.y).toBeGreaterThan(0);
      expect(d.y).toBeLessThan(400);
    }
    expect(s.dots.at(-1)!.r).toBeGreaterThan(s.dots[0]!.r);
    expect(s.outlineD.startsWith("M")).toBe(true);
    expect(s.labels[0]).toMatchObject({ text: "Bengaluru", bold: true });
  });

  it("gives every band (incl. flight) its own colour and legend slot", () => {
    expect(BAND_ORDER).toContain("flight");
    expect(new Set(BAND_ORDER.map((b) => BAND_COLORS[b])).size).toBe(BAND_ORDER.length);
  });

  it("places labels without overlaps", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `p${i}`, name: `Place ${i}`, lat: 10 + (i % 6) * 0.5, lng: 75 + Math.floor(i / 6) * 0.6, band: "4h" as const, score: 100 - i,
    }));
    const s = buildScene({ origin, points: many }, null, { width: 360, height: 400, maxLabels: 8 });
    expect(s.labels.length).toBeLessThanOrEqual(9);
    const boxes = s.labels.map((l) => {
      const w = textWidth(l.text, l.size) * (l.bold ? 1.08 : 1);
      const x0 = l.anchor === "start" ? l.x : l.anchor === "end" ? l.x - w : l.x - w / 2;
      return { x0, x1: x0 + w, y0: l.y - l.size * 0.85, y1: l.y + l.size * 0.25 };
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!, b = boxes[j]!;
        expect(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0).toBe(false);
      }
  });

  it("zooms to the region, or shows all of India for far-flung points", () => {
    const near = viewBBox(origin, points);
    expect(near.north - near.south).toBeGreaterThanOrEqual(9);
    expect(near.north).toBeLessThan(25);
    const far = viewBBox(origin, [...points, { id: "leh", name: "Leh", lat: 34.16, lng: 77.58, band: "far", score: 50 }]);
    expect(far).toEqual(INDIA_BBOX);
  });

  it("projects with a uniform scale and outline path data", () => {
    const { project } = fitProjection(INDIA_BBOX, 300, 320, 10);
    const [x0, y0] = project(INDIA_BBOX.west, INDIA_BBOX.north);
    const [x1, y1] = project(INDIA_BBOX.east, INDIA_BBOX.south);
    expect(x0).toBeGreaterThanOrEqual(9.9);
    expect(y0).toBeGreaterThanOrEqual(9.9);
    expect(x1).toBeLessThanOrEqual(290.1);
    expect(y1).toBeLessThanOrEqual(310.1);
    expect(outlinePath(outline, project).match(/Z/g)!.length).toBeGreaterThan(10);
  });
});
