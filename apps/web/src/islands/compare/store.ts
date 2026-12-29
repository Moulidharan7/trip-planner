/**
 * Compare selection (max 3 places), kept in sessionStorage "kc.compare" so it survives going to a
 * destination page and back. Every access is wrapped in try/catch – private mode must never break the page.
 */
export const COMPARE_KEY = "kc.compare";
export const MAX_COMPARE = 3;

/** Clean a list of ids: strings only, unique, known ids (if given), max 3. */
export function cleanIds(raw: unknown, known?: ReadonlySet<string>): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const ids = list
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && (!known || known.has(s)));
  return [...new Set(ids)].slice(0, MAX_COMPARE);
}

export function getCompare(): string[] {
  try {
    return cleanIds(JSON.parse(sessionStorage.getItem(COMPARE_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function setCompare(ids: string[]): void {
  try {
    if (ids.length) sessionStorage.setItem(COMPARE_KEY, JSON.stringify(cleanIds(ids)));
    else sessionStorage.removeItem(COMPARE_KEY);
  } catch {
    /* storage unavailable – keep working in memory */
  }
}

/** Add or remove `id`. Returns the new list, or null when adding would exceed the max. */
export function toggleId(list: string[], id: string): string[] | null {
  if (list.includes(id)) return list.filter((x) => x !== id);
  if (list.length >= MAX_COMPARE) return null;
  return [...list, id];
}

/** Compare page link: /compare?ids=a,b&<query params>. */
export const compareSearch = (ids: string[], qs: string) => `ids=${ids.join(",")}${qs ? `&${qs}` : ""}`;
