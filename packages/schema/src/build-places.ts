/**
 * One-time script: builds data/curated/places.json – every Indian city, town and city suburb, so people
 * can start from any town (not only the 40 curated cities) and "Use my location" can say "near Whitefield".
 *
 * Sources (free, attributed on /attribution):
 * - OpenStreetMap (ODbL) via one Overpass query: place=city|town|suburb|quarter nodes.
 * - GeoNames (CC BY 4.0): cities500 (towns with 500+ people) and the IN dump (only to look up each place's state).
 *
 * Run: pnpm --filter @kc/schema places   (downloads into data/raw/, which is gitignored)
 * Output rows: [name, state, lat, lng, kind, near]  kind "t" = city/town, "s" = suburb; near = parent town for suburbs.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { STATE_CODES } from "./index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const raw = join(root, "data/raw/places");
mkdirSync(raw, { recursive: true });
const UA = "Trippick/0.1 (https://github.com/Moulidharan7/trip-planner; open-source trip finder)";

async function download(url: string, file: string, init?: RequestInit) {
  const path = join(raw, file);
  if (existsSync(path)) return path;
  console.log(`downloading ${url}`);
  const res = await fetch(url, { ...init, headers: { "user-agent": UA, ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  return path;
}
const unzip = (zip: string, member: string) => {
  const out = join(raw, member);
  if (!existsSync(out)) execFileSync("unzip", ["-o", "-q", zip, member, "-d", raw]);
  return readFileSync(out, "utf8");
};

/* ------------------------------ downloads ------------------------------ */
const overpass = `[out:csv(::lat,::lon,place,name,"name:en",population;true;"\\t")][timeout:300];
area["ISO3166-1"="IN"][admin_level=2]->.in;
node["place"~"^(city|town|suburb|quarter)$"]["name"](area.in);
out;`;
const osmFile = await download("https://overpass-api.de/api/interpreter", "osm-places.tsv", {
  method: "POST",
  body: new URLSearchParams({ data: overpass }),
});
const gnZip = await download("https://download.geonames.org/export/dump/cities500.zip", "cities500.zip");
const inZip = await download("https://download.geonames.org/export/dump/IN.zip", "IN.zip");
const admin1 = readFileSync(await download("https://download.geonames.org/export/dump/admin1CodesASCII.txt", "admin1.txt"), "utf8");

/* --------------------------- state lookup grid --------------------------- */
// GeoNames admin1 name → our StateCode
const STATE_BY_NAME: Record<string, (typeof STATE_CODES)[number]> = {
  "Andaman and Nicobar": "AN", "Andhra Pradesh": "AP", "Arunachal Pradesh": "AR", Assam: "AS", Bihar: "BR",
  Chandigarh: "CH", Chhattisgarh: "CG", Delhi: "DL", Goa: "GA", Gujarat: "GJ", "Himachal Pradesh": "HP",
  Haryana: "HR", Jharkhand: "JH", "Jammu and Kashmir": "JK", Karnataka: "KA", Kerala: "KL", Ladakh: "LA",
  Lakshadweep: "LD", Maharashtra: "MH", Meghalaya: "ML", Manipur: "MN", "Madhya Pradesh": "MP", Mizoram: "MZ",
  Nagaland: "NL", Odisha: "OR", Punjab: "PB", Puducherry: "PY", Rajasthan: "RJ", Sikkim: "SK", Telangana: "TG",
  "Tamil Nadu": "TN", Tripura: "TR", Uttarakhand: "UK", "Uttar Pradesh": "UP", "West Bengal": "WB",
  "Dadra and Nagar Haveli and Daman and Diu": "DD",
};
const admin1Code = new Map<string, string>();
for (const line of admin1.split("\n")) {
  const [code, name] = line.split("\t");
  if (code?.startsWith("IN.") && name && STATE_BY_NAME[name]) admin1Code.set(code.slice(3), STATE_BY_NAME[name]!);
}

// 0.1° grid of GeoNames populated places (≈546k points) → nearest point's state
const grid = new Map<string, { lat: number; lng: number; st: string }[]>();
const key = (lat: number, lng: number) => `${Math.floor(lat * 10)},${Math.floor(lng * 10)}`;
for (const line of unzip(inZip, "IN.txt").split("\n")) {
  const f = line.split("\t");
  if (f[6] !== "P") continue;
  const st = admin1Code.get(f[10] ?? "");
  if (!st) continue;
  const lat = Number(f[4]), lng = Number(f[5]);
  const k = key(lat, lng);
  (grid.get(k) ?? grid.set(k, []).get(k)!).push({ lat, lng, st });
}
/** Enclaves / border towns the nearest-place lookup gets wrong. */
const STATE_FIX: Record<string, string> = { Mahe: "PY", Kalka: "HR", Yanam: "PY", Karaikal: "PY", Silvassa: "DD", Diu: "DD" };
function stateAt(lat: number, lng: number): string | undefined {
  for (let r = 0; r <= 3; r++) {
    let best: { d: number; st: string } | undefined;
    const cy = Math.floor(lat * 10), cx = Math.floor(lng * 10);
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r; x <= cx + r; x++)
        for (const p of grid.get(`${y},${x}`) ?? []) {
          const d = (p.lat - lat) ** 2 + ((p.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
          if (!best || d < best.d) best = { d, st: p.st };
        }
    if (best) return best.st;
  }
  return undefined;
}

/* ------------------------------- places ------------------------------- */
type Row = { name: string; lat: number; lng: number; kind: "t" | "s"; pop: number; rank: number };
const ascii = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
const latin = (s: string) => /^[A-Za-z0-9 .,'()&-]+$/.test(s);
const norm = (s: string) => ascii(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  111 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

const rows: Row[] = [];
const RANK: Record<string, number> = { city: 0, town: 1, suburb: 2, quarter: 3 };
for (const line of readFileSync(osmFile, "utf8").split("\n").slice(1)) {
  const [lat, lng, place, name, nameEn, pop] = line.split("\t");
  if (!lat || !place || !(place in RANK)) continue;
  const n = [nameEn, name].map((s) => ascii(s ?? "")).find((s) => s && latin(s));
  if (!n) continue;
  rows.push({
    name: n, lat: Number(lat), lng: Number(lng), kind: place === "city" || place === "town" ? "t" : "s",
    pop: Number.parseInt((pop ?? "").replace(/\D/g, "")) || 0, rank: RANK[place]!,
  });
}
// GeoNames towns OSM doesn't have (same name within 5 km = same place)
const osmTowns = rows.filter((r) => r.kind === "t");
for (const line of unzip(gnZip, "cities500.txt").split("\n")) {
  const f = line.split("\t");
  if (f[8] !== "IN") continue;
  const name = ascii(f[1] ?? "");
  if (!latin(name)) continue;
  const r: Row = { name, lat: Number(f[4]), lng: Number(f[5]), kind: "t", pop: Number(f[14]) || 0, rank: 1 };
  if (osmTowns.some((o) => norm(o.name) === norm(name) && km(o, r) < 5)) continue;
  rows.push(r);
}

// drop duplicates (same name within 2 km), keep the higher-ranked one
rows.sort((a, b) => a.rank - b.rank || b.pop - a.pop || a.name.localeCompare(b.name));
const seen = new Map<string, Row[]>();
const kept: Row[] = [];
for (const r of rows) {
  const same = seen.get(norm(r.name)) ?? [];
  if (same.some((o) => km(o, r) < 2)) continue;
  same.push(r);
  seen.set(norm(r.name), same);
  kept.push(r);
}

// parent town for suburbs ("Anna Nagar · near Chennai"); prefer cities, then big towns
const parents = kept.filter((r) => r.kind === "t" && (r.rank === 0 || r.pop >= 100000));
const out: (string | number)[][] = [];
let noState = 0;
for (const r of kept) {
  const st = STATE_FIX[r.name] ?? stateAt(r.lat, r.lng);
  if (!st) {
    noState++;
    continue;
  }
  const lat = Math.round(r.lat * 1000) / 1000, lng = Math.round(r.lng * 1000) / 1000;
  if (r.kind === "s") {
    let near: Row | undefined, best = 40;
    for (const p of parents) {
      const d = km(p, r);
      if (d < best) (best = d), (near = p);
    }
    out.push([r.name, st, lat, lng, "s", near?.name ?? ""]);
  } else out.push([r.name, st, lat, lng, "t", ""]);
}

const file = join(root, "data/curated/places.json");
writeFileSync(
  file,
  JSON.stringify({
    source: "© OpenStreetMap contributors (ODbL); GeoNames (CC BY 4.0)",
    places: out,
  }).replace(/\],\[/g, "],\n["),
);
const towns = out.filter((r) => r[4] === "t").length;
console.log(`→ data/curated/places.json: ${out.length} places (${towns} towns, ${out.length - towns} suburbs; ${noState} skipped, no state)`);
