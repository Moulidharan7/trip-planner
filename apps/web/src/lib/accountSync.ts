/**
 * Sync for signed-in users (loaded on demand – never for signed-out visitors).
 * - Saved trips: union by id, newest savedAt wins; removals are tombstones (id → removedAt) so a trip
 *   deleted on one device doesn't come back from another. Local storage stays the source for the UI.
 * - Prefs: last start city/town + language. Local values win; empty local values are filled from the server.
 *   GPS-based places ("Use my location") are never uploaded.
 * - Polls created on this device (admin tokens in kc.polls) are claimed for "My polls".
 */
import { api, authHint } from "./account";
import { SAVED_KEY, listSaved, type SavedTrip } from "./saved";

export const REMOVED_KEY = "kc.savedRemoved";
const MAX_REMOVED = 500;

export interface SavedData {
  items: SavedTrip[];
  removed: Record<string, number>;
}

/** Pure merge of two saved-trip states (unit-tested). Items are sorted newest first. */
export function mergeSaved(a: SavedData, b: SavedData): SavedData {
  const removed: Record<string, number> = { ...a.removed };
  for (const [id, ts] of Object.entries(b.removed)) removed[id] = Math.max(removed[id] ?? 0, ts);
  const byId = new Map<string, SavedTrip>();
  for (const t of [...a.items, ...b.items]) {
    const prev = byId.get(t.id);
    if (!prev || t.savedAt > prev.savedAt) byId.set(t.id, t);
  }
  const items = [...byId.values()].filter((t) => !(removed[t.id] !== undefined && removed[t.id]! >= t.savedAt));
  items.sort((x, y) => y.savedAt - x.savedAt);
  // tombstones only matter while some device may still hold the trip: keep the newest MAX_REMOVED
  const live = new Set(items.map((t) => t.id));
  const kept = Object.entries(removed)
    .filter(([id]) => !live.has(id))
    .sort((x, y) => y[1] - x[1])
    .slice(0, MAX_REMOVED);
  return { items: items.slice(0, 200), removed: Object.fromEntries(kept) };
}

const sameSaved = (x: SavedData, y: SavedData) => JSON.stringify(x) === JSON.stringify(y);

function readRemoved(): Record<string, number> {
  try {
    const r = JSON.parse(localStorage.getItem(REMOVED_KEY) ?? "{}");
    return r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeLocal(d: SavedData) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(d.items));
    localStorage.setItem(REMOVED_KEY, JSON.stringify(d.removed));
  } catch {
    /* storage full */
  }
}

/** Only the fields the server accepts (drops anything unexpected written by older code). */
function clean(t: SavedTrip): SavedTrip {
  const out: SavedTrip = { id: t.id, name: t.name, state: t.state, url: t.url, savedAt: t.savedAt };
  if (t.summary) out.summary = t.summary;
  if (t.photo && t.photo.startsWith("https://")) out.photo = t.photo;
  return out;
}

/** Pull → merge → write local → push if the server copy differs. Returns false when the API failed. */
export async function syncSaved(): Promise<boolean> {
  const remote = await api<{ data: SavedData | null }>("/api/me/data/saved");
  if (!remote.ok) return false;
  const local: SavedData = { items: listSaved().filter((t) => /^[a-z0-9-]{1,80}$/.test(t.id)).map(clean), removed: readRemoved() };
  const server: SavedData = remote.data.data ?? { items: [], removed: {} };
  const merged = mergeSaved(local, { items: server.items ?? [], removed: server.removed ?? {} });
  if (!sameSaved(merged, local)) {
    writeLocal(merged);
    window.dispatchEvent(new CustomEvent("kc:saved"));
  }
  if (remote.data.data && sameSaved(merged, server)) return true;
  const put = await api("/api/me/data/saved", { method: "PUT", body: JSON.stringify(merged) });
  return put.ok;
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Debounced push after a local save/remove (called from lib/saved.ts). */
export function schedulePush(delay = 1200) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (authHint()) void syncSaved();
  }, delay);
}

/** Record a removal so other devices drop the trip too. */
export function recordRemoval(id: string, at = Date.now()) {
  const r = readRemoved();
  r[id] = at;
  try {
    localStorage.setItem(REMOVED_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
}

interface Prefs {
  city?: string;
  place?: { label: string; lat: number; lng: number };
  lang?: "en" | "hi" | "ta";
}

function localPrefs(lang?: Prefs["lang"]): Prefs {
  const p: Prefs = {};
  try {
    const city = localStorage.getItem("kc.city")?.replace(/"/g, "");
    if (city && /^[a-z0-9-]{1,60}$/.test(city)) p.city = city;
    const place = JSON.parse(localStorage.getItem("kc.place") ?? "null") as
      | { label?: string; lat?: number; lng?: number; me?: boolean }
      | null;
    if (place && !place.me && typeof place.label === "string" && typeof place.lat === "number" && typeof place.lng === "number") {
      p.place = { label: place.label.slice(0, 80), lat: place.lat, lng: place.lng };
    }
  } catch {
    /* ignore */
  }
  if (lang) p.lang = lang;
  return p;
}

/** Local wins; empty local city/place are filled from the server. */
export async function syncPrefs(lang?: Prefs["lang"]): Promise<Prefs | null> {
  const remote = await api<{ data: Prefs | null }>("/api/me/data/prefs");
  if (!remote.ok) return null;
  const server = remote.data.data ?? {};
  const local = localPrefs(lang);
  try {
    if (!local.city && server.city) localStorage.setItem("kc.city", server.city);
    if (!local.place && server.place && !localStorage.getItem("kc.place")) {
      localStorage.setItem("kc.place", JSON.stringify({ ...server.place, me: false }));
    }
  } catch {
    /* ignore */
  }
  const merged: Prefs = { ...server, ...local };
  if (JSON.stringify(merged) !== JSON.stringify(server)) {
    await api("/api/me/data/prefs", { method: "PUT", body: JSON.stringify(merged) });
  }
  return merged;
}

/** Claim polls whose admin token is stored on this device (vote store "kc.polls"). */
export async function claimLocalPolls(): Promise<void> {
  let polls: Record<string, { adminToken?: string }> = {};
  try {
    polls = JSON.parse(localStorage.getItem("kc.polls") ?? "{}") ?? {};
  } catch {
    return;
  }
  const list = Object.entries(polls)
    .filter(([id, p]) => /^[23456789a-km-zA-HJ-NP-Z]{10}$/.test(id) && typeof p?.adminToken === "string")
    .map(([id, p]) => ({ id, adminToken: p.adminToken! }))
    .slice(-30);
  if (list.length) await api("/api/me/polls/claim", { method: "POST", body: JSON.stringify({ polls: list }) });
}

/** Full sync, at most once per browser session per sign-in (sessionStorage "tp.synced"). */
export async function syncAll(lang?: Prefs["lang"], force = false): Promise<void> {
  const hint = authHint();
  if (!hint) return;
  try {
    if (!force && sessionStorage.getItem("tp.synced") === hint) return;
  } catch {
    /* ignore */
  }
  const [ok] = await Promise.all([syncSaved(), syncPrefs(lang), claimLocalPolls()]);
  if (ok) {
    try {
      sessionStorage.setItem("tp.synced", hint);
    } catch {
      /* ignore */
    }
  }
}
