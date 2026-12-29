/**
 * Adds a hero photo (Wikimedia Commons) to destinations that don't have one yet.
 *   pnpm --filter @kc/schema run photos            # only destinations without photo
 *   pnpm --filter @kc/schema run photos -- --force  # refresh all
 * Source: the destination's Wikipedia page lead image → Commons metadata (author + licence).
 * Only freely-licensed images are accepted (CC BY / CC BY-SA / CC0 / Public domain).
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const dir = join(root, "data/curated/destinations");
const UA = "KahaanChalein/0.1 (https://github.com/Moulidharan7/trip-planner; open-source trip finder)";
const force = process.argv.includes("--force");
const FREE = /^(cc[ -]by|cc0|public domain|pd)/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function getJson(url: string): Promise<any> {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Api-User-Agent": UA } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
const stripHtml = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

async function photoFor(sourceUrl: string) {
  const m = sourceUrl.match(/^https:\/\/(\w+)\.wikipedia\.org\/wiki\/(.+)$/);
  if (!m) return undefined;
  const [, wiki, title] = m;
  const sum = await getJson(`https://${wiki}.wikipedia.org/api/rest_v1/page/summary/${title}`);
  const original: string | undefined = sum.originalimage?.source;
  let file: string | undefined;
  if (original) {
    // .../commons/b/ba/File.jpg  or  .../commons/thumb/b/ba/File.jpg/3840px-File.jpg
    const segs = original.split("?")[0]!.split("/");
    file = decodeURIComponent(segs.includes("thumb") ? segs[segs.length - 2]! : segs[segs.length - 1]!);
  }
  if (!file && sum.wikibase_item) {
    // fallback: Wikidata "image" (P18)
    const wd = await getJson(`https://www.wikidata.org/wiki/Special:EntityData/${sum.wikibase_item}.json`);
    file = wd.entities?.[sum.wikibase_item]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  }
  if (!file) return undefined;
  const q = await getJson(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1200&titles=File:${encodeURIComponent(file)}`,
  );
  const page: any = Object.values(q.query?.pages ?? {})[0];
  const info = page?.imageinfo?.[0];
  if (!info) return undefined;
  const meta = info.extmetadata ?? {};
  const licence = stripHtml(meta.LicenseShortName?.value ?? "");
  if (!FREE.test(licence)) return { skipped: `non-free licence "${licence}"` };
  return {
    url: info.thumburl ?? info.url,
    page: info.descriptionurl,
    author: stripHtml(meta.Artist?.value ?? "Unknown").split(/ \d{4}-\d{2}-\d{2}/)[0]!.slice(0, 80) || "Unknown",
    licence,
  };
}

let added = 0;
const misses: string[] = [];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".yaml")).sort()) {
  const path = join(dir, f);
  const doc = parseDocument(readFileSync(path, "utf8"));
  if (doc.has("photo") && !force) continue;
  try {
    const p = await photoFor(String(doc.get("source")));
    if (p && "url" in p) {
      doc.set("photo", p);
      writeFileSync(path, doc.toString({ lineWidth: 0 }));
      added++;
      console.log(`✓ ${f}  ${p.licence}  ${p.author}`);
    } else {
      misses.push(`${f}: ${p && "skipped" in p ? p.skipped : "no lead image"}`);
    }
  } catch (e) {
    misses.push(`${f}: ${(e as Error).message}`);
  }
  await sleep(250); // be polite to Wikimedia
}
console.log(`\nadded ${added} photos; ${misses.length} without:`);
for (const m of misses) console.log("  - " + m);
