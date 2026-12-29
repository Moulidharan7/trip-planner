/**
 * Browser-only storage for the group vote: the shortlist (localStorage "kc.shortlist", max 5),
 * the voter's display name and admin tokens of polls created on this device.
 * Every access is wrapped in try/catch – private mode or full storage must never break the page.
 */
import { useEffect, useState } from "preact/hooks";

export const SHORTLIST_KEY = "kc.shortlist";
export const MAX_SHORTLIST = 5;
const NAME_KEY = "kc.voterName";
const POLLS_KEY = "kc.polls";
const EVENT = "kc:shortlist";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable – keep working in memory */
  }
}

/** Destination ids in the shortlist (deduplicated, max 5). */
export function getShortlist(): string[] {
  const v = read<unknown>(SHORTLIST_KEY, []);
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string"))].slice(0, MAX_SHORTLIST);
}

/** Replace the shortlist and notify every island on the page. */
export function setShortlist(ids: string[]) {
  const next = [...new Set(ids)].slice(0, MAX_SHORTLIST);
  write(SHORTLIST_KEY, next);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
}

/** Add or remove an id. Returns false when adding would exceed the max. */
export function toggleShortlist(id: string): boolean {
  const list = getShortlist();
  if (list.includes(id)) {
    setShortlist(list.filter((x) => x !== id));
    return true;
  }
  if (list.length >= MAX_SHORTLIST) return false;
  setShortlist([...list, id]);
  return true;
}

/** Live shortlist for components; empty on the server/first render so hydration matches. */
export function useShortlist(): string[] {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setList(getShortlist());
    sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key === SHORTLIST_KEY) sync();
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return list;
}

export const getVoterName = (): string => read<string>(NAME_KEY, "");
export const setVoterName = (name: string) => write(NAME_KEY, name);

interface SavedPoll {
  adminToken: string;
  title: string;
  createdAt: string;
}
type SavedPolls = Record<string, SavedPoll>;

/** Remember the admin token of a poll created on this device (lets the creator delete it). */
export function savePoll(id: string, poll: SavedPoll) {
  write(POLLS_KEY, { ...read<SavedPolls>(POLLS_KEY, {}), [id]: poll });
}
export const getSavedPoll = (id: string): SavedPoll | undefined => read<SavedPolls>(POLLS_KEY, {})[id];
export function forgetPoll(id: string) {
  const all = read<SavedPolls>(POLLS_KEY, {});
  delete all[id];
  write(POLLS_KEY, all);
}
