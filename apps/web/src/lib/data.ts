/**
 * Build-time access to the generated data bundle (data/generated/bundle.json).
 * Islands fetch the same file at runtime from /data/bundle.json (see loadBundle()).
 */
import type { DataBundle, Destination, City } from "@kc/schema";
import bundleJson from "../../../../data/generated/bundle.json";

export const bundle = bundleJson as unknown as DataBundle;
export const destinations: Destination[] = bundle.destinations;
export const cities: City[] = bundle.cities;
export const destById = new Map(destinations.map((d) => [d.id, d]));
export const cityById = new Map(cities.map((c) => [c.id, c]));

/** Runtime loader for islands (cached per page). */
let cache: Promise<DataBundle> | undefined;
export function loadBundle(): Promise<DataBundle> {
  cache ??= fetch("/data/bundle.json").then((r) => r.json() as Promise<DataBundle>);
  return cache;
}

export const API_URL: string = import.meta.env.PUBLIC_API_URL ?? "";
export const REPO_URL = "https://github.com/Moulidharan7/trip-planner";
export const reportUrl = (title: string) =>
  `${REPO_URL}/issues/new?labels=data&title=${encodeURIComponent(title)}`;
