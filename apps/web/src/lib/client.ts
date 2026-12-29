/**
 * Client-safe helpers for islands. Never import ./data.ts from an island – it embeds the whole
 * data bundle into the JS. Islands load the bundle at runtime with loadBundle() instead.
 */
import type { DataBundle } from "@kc/schema";

let cache: Promise<DataBundle> | undefined;
/** Runtime loader (cached per page). Served from /data/bundle.json, cached by the service worker. */
export function loadBundle(): Promise<DataBundle> {
  cache ??= fetch("/data/bundle.json").then((r) => {
    if (!r.ok) throw new Error(`bundle ${r.status}`);
    return r.json() as Promise<DataBundle>;
  });
  cache.catch(() => (cache = undefined)); // allow retry after a failed fetch
  return cache;
}

/** API base URL; empty = same origin (production: one Worker serves site + /api). */
export const API_URL: string = import.meta.env.PUBLIC_API_URL ?? "";
/** @deprecated Do not link the source code in the UI (owner decision). Kept until Base/attribution drop it. */
export const REPO_URL = "https://github.com/Moulidharan7/trip-planner";
/**
 * "Report a problem" link → the in-app feedback form (never GitHub). `title` prefills the message;
 * pass `page` (site path) and `lang` when known – otherwise the form uses the referring page.
 */
export function reportUrl(title: string, opts: { page?: string; lang?: "en" | "hi" | "ta" } = {}): string {
  const q = new URLSearchParams({ kind: "data" });
  if (title) q.set("subject", title);
  if (opts.page) q.set("page", opts.page);
  const base = opts.lang && opts.lang !== "en" ? `/${opts.lang}/feedback` : "/feedback";
  return `${base}?${q}`;
}
