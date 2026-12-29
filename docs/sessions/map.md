# Worker: MAP (`apps/web/src/components/map`)

**Owns:** `apps/web/src/components/map/**`, `apps/web/public/geo/**`, locales `map.json`,
optional demo page `apps/web/src/pages/dev/map.astro` (add `<meta name="robots" content="noindex">`).
Implement the two contracts (keep the props):

## `DestinationMap` – interactive map for one destination
- MapLibre GL (`maplibre-gl` is installed) loaded with a **dynamic import when visible** (not in first-load JS).
- Style: OpenFreeMap `https://tiles.openfreemap.org/styles/liberty`. Fetch the style JSON and **remove every
  layer that draws country borders** (source-layer `boundary` with `admin_level` ≤ 2, including disputed and
  maritime). Add our official outline `/geo/india-outline.json` (CC0, datameet; GeoJSON FeatureCollection)
  as a subtle line layer. This is a legal requirement for an Indian app – India's borders must follow the
  official outline. State borders (admin_level 4) may stay.
- Marker at the destination, zoom ~9, attribution "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors".
- Fallback when offline / WebGL fails: the static SVG mini-map (outline + dot).

## `WeekendMap` – tile-free "Weekend Map of <city>"
- SVG India outline (from `/geo/india-outline.json`, fetched once and cached) with a simple projection
  (equirectangular with cos(lat) correction is fine), origin as a star, destination dots coloured by band
  (≤4 h, ≤8 h, overnight, far) with a legend, dot size by score, labels for the top ~8.
- Each dot is an accessible button (aria-label "Coorg, ~5 h"); tap → `onSelect(id)`. Responsive at 360 px.
- Export `drawWeekendMap(ctx: CanvasRenderingContext2D, props, opts)` that draws the same map onto a canvas
  (1080×1350) with title "Weekend Map of <city>" – used for the viral share image.
- Verify visually (dev page): Kashmir/Ladakh and Arunachal show India's official outline with no OSM
  country-border lines on `DestinationMap` at zoom 4–6. Describe what you checked in the report.
