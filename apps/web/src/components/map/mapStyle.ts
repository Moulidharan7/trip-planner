/**
 * Turns the OpenFreeMap "liberty" style into one that is legal to show in India:
 *
 * 1. Every layer drawn from the `boundary` source-layer is removed – this drops OSM's international,
 *    disputed (LoC/LAC, claim lines) and maritime borders, which follow the de-facto situation and not
 *    India's official boundary.
 * 2. State/district borders are re-added as ONE layer with a strict filter: non-disputed, non-maritime,
 *    no `claimed_by`, admin_level ≥ 3, and only where the line lies fully inside India's official outline
 *    and not inside the Jammu & Kashmir / Ladakh zone. OSM puts Pakistani and Chinese district lines
 *    inside PoK, Gilgit-Baltistan and Aksai Chin (verified in the tiles at z10+), so in that zone we draw
 *    no internal lines at all; Indian state borders elsewhere stay.
 * 3. State labels inside the same zone are hidden (OSM labels "Azad Kashmir", "Gilgit-Baltistan"),
 *    except Jammu and Kashmir and Ladakh.
 * 4. The official India outline (datameet, CC0) is added as a line layer above the land.
 *
 * Pure (no DOM) so it can be unit-tested.
 */
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSourceSpecification,
  LayerSpecification,
  LineLayerSpecification,
  StyleSpecification,
  VectorSourceSpecification,
} from "maplibre-gl";
import type { OutlineGeoJSON } from "./geo";

export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

export const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">© OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> ' +
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';

export const OUTLINE_SOURCE = "kc-india-outline";
export const OUTLINE_LAYER = "kc-india-outline";
export const STATE_BORDER_LAYER = "kc-state-borders";

/**
 * Jammu & Kashmir / Ladakh zone (incl. PoK, Gilgit-Baltistan, Shaksgam, Aksai Chin) with a generous
 * margin. No internal admin lines and no foreign state labels are drawn inside it. The southern edge runs
 * through Pakistan (outside our outline), Indian Punjab/Himachal or Tibet only, so a line that crosses
 * the edge and is still fully inside India can only be an Indian state/district border.
 */
export const KASHMIR_ZONE: { type: "Polygon"; coordinates: [number, number][][] } = {
  type: "Polygon",
  coordinates: [
    [
      [72.0, 31.6],
      [75.4, 31.6],
      [75.4, 32.2],
      [80.8, 32.2],
      [80.8, 37.3],
      [72.0, 37.3],
      [72.0, 31.6],
    ],
  ],
};

/** State labels we keep inside KASHMIR_ZONE (Indian UTs). */
const KEEP_STATE_LABELS = ["Jammu and Kashmir", "Ladakh"];

/** True for every layer that draws OSM boundaries (country, disputed, maritime, state …). */
export function isBoundaryLayer(layer: LayerSpecification): boolean {
  return "source-layer" in layer && layer["source-layer"] === "boundary";
}

/** Filter for the state/district border layer – see the file comment. */
export function stateBorderFilter(outline: OutlineGeoJSON): FilterSpecification {
  return [
    "all",
    ["==", ["typeof", ["get", "admin_level"]], "number"],
    [">=", ["get", "admin_level"], 3],
    ["<=", ["get", "admin_level"], 6],
    ["!=", ["get", "maritime"], 1],
    ["!=", ["get", "disputed"], 1],
    ["!", ["has", "claimed_by"]],
    ["within", outline],
    ["!", ["within", KASHMIR_ZONE]],
  ] as FilterSpecification;
}

/**
 * Inline the vector TileJSON (tiles + zoom range) so our own attribution text is used instead of the one
 * MapLibre would read from the TileJSON.
 */
export interface TileJSON {
  tiles: string[];
  minzoom?: number;
  maxzoom?: number;
  bounds?: [number, number, number, number];
}

/** Returns a new style that is safe to show in India (see the file comment). Does not mutate `style`. */
export function prepareStyle(style: StyleSpecification, outline: OutlineGeoJSON, tileJson?: TileJSON): StyleSpecification {
  const sources = { ...style.sources };
  for (const [id, src] of Object.entries(sources)) {
    if (src.type === "vector") {
      const v: VectorSourceSpecification = { ...src, attribution: ATTRIBUTION };
      if (tileJson && v.url) {
        delete v.url;
        Object.assign(v, { tiles: tileJson.tiles, minzoom: tileJson.minzoom ?? 0, maxzoom: tileJson.maxzoom ?? 14 });
        if (tileJson.bounds) v.bounds = tileJson.bounds;
      }
      sources[id] = v;
    }
  }
  sources[OUTLINE_SOURCE] = { type: "geojson", data: outline as unknown as GeoJSONSourceSpecification["data"] };

  const original = style.layers.find((l) => isBoundaryLayer(l) && l.type === "line" && l.id === "boundary_3") as
    | LineLayerSpecification
    | undefined;
  const firstBoundary = style.layers.find(isBoundaryLayer) as LineLayerSpecification | undefined;

  const layers: LayerSpecification[] = [];
  let inserted = false;
  for (const layer of style.layers) {
    if (isBoundaryLayer(layer)) {
      if (!inserted && firstBoundary) {
        layers.push(stateBorderLayer(firstBoundary.source, original, outline), outlineLayer());
        inserted = true;
      }
      continue; // drop every OSM boundary layer
    }
    if (layer.type === "symbol" && "source-layer" in layer && layer["source-layer"] === "place" && isStateLabel(layer)) {
      layers.push({ ...layer, filter: hideInKashmirZone(layer.filter) });
      continue;
    }
    layers.push(layer);
  }
  if (!inserted) layers.push(outlineLayer());
  return { ...style, sources, layers };
}

function isStateLabel(layer: LayerSpecification): boolean {
  return layer.id.includes("state") || JSON.stringify("filter" in layer ? layer.filter : null).includes('["==",["get","class"],"state"]');
}

function hideInKashmirZone(filter: FilterSpecification | undefined): FilterSpecification {
  const keep: ExpressionSpecification = [
    "any",
    ["!", ["within", KASHMIR_ZONE]],
    ["in", ["coalesce", ["get", "name:en"], ["get", "name"]], ["literal", KEEP_STATE_LABELS]],
  ];
  return (filter ? ["all", filter, keep] : keep) as FilterSpecification;
}

function stateBorderLayer(source: string, original: LineLayerSpecification | undefined, outline: OutlineGeoJSON): LineLayerSpecification {
  return {
    id: STATE_BORDER_LAYER,
    type: "line",
    source,
    "source-layer": "boundary",
    minzoom: original?.minzoom ?? 5,
    filter: stateBorderFilter(outline),
    layout: { "line-join": "round" },
    paint: original?.paint ?? {
      "line-color": "hsl(0, 0%, 70%)",
      "line-dasharray": [1, 1],
      "line-width": ["interpolate", ["linear"], ["zoom"], 7, 1, 11, 2],
    },
  };
}

function outlineLayer(): LineLayerSpecification {
  return {
    id: OUTLINE_LAYER,
    type: "line",
    source: OUTLINE_SOURCE,
    layout: { "line-join": "round", "line-cap": "round" },
    // same look as the country border it replaces, so it reads as India's border
    paint: {
      "line-color": "hsl(248, 1%, 41%)",
      "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 4, 0.9],
      "line-width": ["interpolate", ["linear"], ["zoom"], 3, 1, 5, 1.3, 12, 3],
    },
  };
}
