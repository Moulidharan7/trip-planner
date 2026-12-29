/**
 * BUILD-TIME access to the generated data bundle (Astro frontmatter / getStaticPaths only).
 * Islands must import from ./client.ts instead (this file embeds the whole bundle).
 */
import type { DataBundle, Destination, City } from "@kc/schema";
import bundleJson from "../../../../data/generated/bundle.json";

export const bundle = bundleJson as unknown as DataBundle;
export const destinations: Destination[] = bundle.destinations;
export const cities: City[] = bundle.cities;
export const destById = new Map(destinations.map((d) => [d.id, d]));
export const cityById = new Map(cities.map((c) => [c.id, c]));

// Re-exported for existing build-time imports.
export { loadBundle, API_URL, REPO_URL, reportUrl } from "./client.ts";
