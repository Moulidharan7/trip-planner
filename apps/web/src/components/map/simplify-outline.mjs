// Builds public/geo/india-outline-detail.geojson – a more detailed official outline for the interactive map
// (zoom ≥ 8 needs better than the 60 KB outline used by the SVG maps). ".geojson" so the service worker
// does not precache it (the tile map needs the network anyway).
//
// Source: datameet/maps Country/india-composite.geojson (CC0) – official boundary of India.
//   curl -sSLo /tmp/india-composite.geojson https://raw.githubusercontent.com/datameet/maps/master/Country/india-composite.geojson
//   node apps/web/src/components/map/simplify-outline.mjs /tmp/india-composite.geojson
import { readFileSync, writeFileSync } from "node:fs";

const TOLERANCE = 0.002; // degrees (~200 m) – Douglas–Peucker
const src = process.argv[2];
if (!src) throw new Error("usage: node simplify-outline.mjs <india-composite.geojson>");
const g = JSON.parse(readFileSync(src, "utf8"));

function dp(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const ex = ax + t * dx - px, ey = ay + t * dy - py, d = ex * ex + ey * ey;
      if (d > max) { max = d; idx = i; }
    }
    if (idx > 0 && max > tol * tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const r3 = (n) => Math.round(n * 1000) / 1000;
let before = 0, after = 0;
const polys = [];
for (const f of g.features) {
  for (const poly of f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]) {
    const rings = [];
    for (const ring of poly) {
      before += ring.length;
      // split the closed ring in two halves so DP keeps a proper polygon
      const mid = Math.floor(ring.length / 2);
      let s = [...dp(ring.slice(0, mid + 1), TOLERANCE), ...dp(ring.slice(mid), TOLERANCE).slice(1)].map(([x, y]) => [r3(x), r3(y)]);
      s = s.filter((p, i) => i === 0 || p[0] !== s[i - 1][0] || p[1] !== s[i - 1][1]);
      if (s.length >= 4) { rings.push(s); after += s.length; }
    }
    if (rings.length) polys.push(rings);
  }
}
const out = {
  type: "FeatureCollection",
  features: [{
    type: "Feature",
    properties: { name: "India", source: `datameet/maps Country/india-composite.geojson (CC0) – official boundary of India incl. disputed territories, Douglas–Peucker ${TOLERANCE}°` },
    geometry: { type: "MultiPolygon", coordinates: polys },
  }],
};
const dest = new URL("../../../public/geo/india-outline-detail.geojson", import.meta.url);
writeFileSync(dest, JSON.stringify(out));
console.log(`${before} → ${after} vertices, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB → ${dest.pathname}`);
