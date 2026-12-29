// Copies the generated data bundle into public/ so islands can fetch it at runtime.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
const src = new URL("../../../data/generated/bundle.json", import.meta.url);
if (!existsSync(src)) {
  console.error("data/generated/bundle.json missing – run `pnpm data` at the repo root first");
  process.exit(1);
}
mkdirSync(new URL("../public/data/", import.meta.url), { recursive: true });
copyFileSync(src, new URL("../public/data/bundle.json", import.meta.url));
const places = new URL("../../../data/generated/places.json", import.meta.url);
if (existsSync(places)) copyFileSync(places, new URL("../public/data/places.json", import.meta.url));
console.log("copied bundle.json + places.json → public/data/");
