import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { DataBundle, Destination, Query } from "@kc/schema";
import { defaultQuery } from "../src/index.ts";

const BUNDLE = fileURLToPath(new URL("../../../data/generated/bundle.json", import.meta.url));

/** Real curated data (run `pnpm data` first). */
export function loadBundle(): DataBundle {
  if (!existsSync(BUNDLE)) throw new Error(`Missing ${BUNDLE} – run \`pnpm data\` first`);
  return JSON.parse(readFileSync(BUNDLE, "utf8")) as DataBundle;
}

export function q(originId: string, over: Partial<Query> = {}): Query {
  return { ...defaultQuery(originId, new Date(2027, 0, 15)), ...over };
}

/** Minimal valid destination for synthetic tests. */
export function dest(over: Partial<Destination> = {}): Destination {
  return {
    id: "test",
    name: "Test Hills",
    state: "KA",
    lat: 13.5,
    lng: 75.8,
    cat: ["hills"],
    interests: ["relax"],
    fit: { family: 5, friends: 4, couple: 4, solo: 3, kids: 5, seniors: 4 },
    best: [10, 11, 12, 1, 2],
    peak: [12],
    highlights: [],
    closures: [],
    days: [2, 3],
    budget: 2,
    stayAltitudeM: 1000,
    remote: 0,
    about: "A synthetic destination used in tests.",
    places: [
      { name: "Falls A", type: "Waterfall", desc: "A waterfall." },
      { name: "View B", type: "Viewpoint", desc: "A viewpoint." },
      { name: "Falls C", type: "Waterfall", desc: "Another waterfall." },
      { name: "Temple D", type: "Temple", desc: "A temple." },
      { name: "Lake E", type: "Lake", desc: "A lake." },
    ],
    source: "https://en.wikipedia.org/wiki/Test",
    verified: false,
    ...over,
  };
}
