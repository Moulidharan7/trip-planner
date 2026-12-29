/**
 * Validates data/curated/** against the Zod schemas and writes data/generated/bundle.json.
 *   pnpm data        → validate + write
 *   pnpm validate    → validate only (CI)
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { City, Destination, HolidayFile, StateCode as StateCodeSchema, type DataBundle } from "./index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const cur = join(root, "data/curated");
const checkOnly = process.argv.includes("--check");
const errors: string[] = [];

function load<T>(file: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): T | undefined {
  try {
    const raw = parse(readFileSync(file, "utf8"));
    const r = schema.safeParse(raw);
    if (!r.success) {
      for (const i of r.error.issues) errors.push(`${file.replace(root + "/", "")}: ${i.path.join(".")} – ${i.message}`);
      return undefined;
    }
    return r.data;
  } catch (e) {
    errors.push(`${file}: ${(e as Error).message}`);
    return undefined;
  }
}

const destDir = join(cur, "destinations");
const destinations = readdirSync(destDir)
  .filter((f) => f.endsWith(".yaml"))
  .sort()
  .map((f) => {
    const d = load(join(destDir, f), Destination);
    if (d && `${d.id}.yaml` !== f) errors.push(`${f}: id "${d.id}" must match file name`);
    return d;
  })
  .filter((d): d is Destination => !!d);

const cities = load(join(cur, "cities.yaml"), z.array(City)) ?? [];
const holDir = join(cur, "holidays");
const holidays = readdirSync(holDir)
  .filter((f) => f.endsWith(".yaml"))
  .flatMap((f) => load(join(holDir, f), HolidayFile)?.holidays ?? []);

// cross-file checks
const dupe = (ids: string[]) => ids.filter((x, i) => ids.indexOf(x) !== i);
for (const id of dupe(destinations.map((d) => d.id))) errors.push(`duplicate destination id: ${id}`);
for (const id of dupe(cities.map((c) => c.id))) errors.push(`duplicate city id: ${id}`);
for (const d of destinations) {
  if (d.days[0] > d.days[1]) errors.push(`${d.id}: days min > ideal`);
  for (const p of dupe(d.places.map((p) => p.name))) errors.push(`${d.id}: duplicate place ${p}`);
}

if (errors.length) {
  console.error(`✗ ${errors.length} data error(s):\n  ` + errors.join("\n  "));
  process.exit(1);
}

// places.json – every town/suburb for the origin picker (built by build-places.ts, committed)
const PlaceRow = z.tuple([z.string().min(1), StateCodeSchema, z.number().min(6).max(37.5), z.number().min(68).max(97.5), z.enum(["t", "s"]), z.string()]);
let places: { source: string; places: z.infer<typeof PlaceRow>[] } | undefined;
try {
  const r = z.object({ source: z.string(), places: z.array(PlaceRow).min(1000) }).safeParse(JSON.parse(readFileSync(join(cur, "places.json"), "utf8")));
  if (r.success) places = r.data;
  else errors.push(`places.json: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
} catch (e) {
  errors.push(`places.json: ${(e as Error).message}`);
}

const bundle: DataBundle = {
  version: new Date().toISOString().slice(0, 10),
  destinations,
  cities,
  holidays: holidays.sort((a, b) => a.date.localeCompare(b.date)),
};
console.log(`✓ ${destinations.length} destinations · ${cities.length} cities · ${holidays.length} holidays`);
if (!checkOnly) {
  const out = join(root, "data/generated");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "bundle.json"), JSON.stringify(bundle));
  if (places) writeFileSync(join(out, "places.json"), JSON.stringify(places));
  console.log(`→ data/generated/bundle.json (${(JSON.stringify(bundle).length / 1024).toFixed(0)} KB)`);
}
