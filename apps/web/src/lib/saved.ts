/**
 * Saved trips (offline). Stored in localStorage "kc.saved"; the page itself is put into the service
 * worker's "pages" cache so it opens without network.
 * Signed-in users: every save/remove also syncs to the account (lib/accountSync.ts, loaded on demand).
 * Signed out, behaviour is unchanged apart from a "kc:saved" window event after each change.
 */
import { authHint } from "./account";
export interface SavedTrip {
  /** destination id */
  id: string;
  name: string;
  state: string;
  /** page path incl. language prefix and query, e.g. "/hi/d/ooty?c=chennai&d=3" */
  url: string;
  /** short line, e.g. "From Chennai · 3 days · Jan" */
  summary?: string;
  photo?: string;
  savedAt: number;
}

export const SAVED_KEY = "kc.saved";

export function listSaved(): SavedTrip[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.id === "string" && typeof x.url === "string") : [];
  } catch {
    return [];
  }
}

function write(list: SavedTrip[]) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {
    /* storage full / private mode */
  }
}

/** Is this destination saved (any query)? */
export const isSaved = (id: string) => listSaved().some((s) => s.id === id);

/** Save (or replace) a trip and cache its page for offline use. */
export async function saveTrip(trip: SavedTrip, extraUrls: string[] = []): Promise<void> {
  write([trip, ...listSaved().filter((s) => s.id !== trip.id)]);
  changed();
  await cacheForOffline([trip.url, trip.url.split("?")[0]!, ...extraUrls], trip.photo);
}

export function removeTrip(id: string): void {
  write(listSaved().filter((s) => s.id !== id));
  changed(id);
}

/** Notify islands; for signed-in users push the change to the account (debounced). */
function changed(removedId?: string) {
  try {
    window.dispatchEvent(new CustomEvent("kc:saved"));
  } catch {
    /* not in a browser */
  }
  if (!authHint()) return;
  import("./accountSync")
    .then((m) => {
      if (removedId) m.recordRemoval(removedId);
      m.schedulePush();
    })
    .catch(() => undefined);
}

/**
 * Put pages into the SW "pages" cache (the NetworkFirst navigation cache in astro.config) and warm the
 * photo cache. Plain fetch() is not a navigation request, so we also write to the cache directly.
 */
async function cacheForOffline(urls: string[], photo?: string): Promise<void> {
  const unique = [...new Set(urls)];
  try {
    if ("caches" in window) {
      const cache = await caches.open("pages");
      await Promise.all(unique.map((u) => cache.add(u).catch(() => undefined)));
    } else {
      await Promise.all(unique.map((u) => fetch(u).catch(() => undefined)));
    }
    if (photo) await fetch(photo, { mode: "no-cors" }).catch(() => undefined);
  } catch {
    /* best effort */
  }
}
