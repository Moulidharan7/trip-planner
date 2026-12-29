/**
 * Link-preview helpers (og:title / og:description) – build-time only, used by .astro pages.
 */

/**
 * Month numbers → compact ranges, wrapping over the new year:
 * [10,11,12,1,2,3] → "Oct–Mar"; [3,4,5,9,10] → "Mar–May, Sep–Oct"; all 12 → null (caller says "all year").
 */
export function monthRanges(months: number[], names: string[]): string | null {
  const set = new Set(months.filter((m) => m >= 1 && m <= 12));
  if (set.size === 0 || set.size === 12) return null;
  // start each run at a month whose previous month is not included (handles Dec→Jan wrap)
  const prev = (m: number) => (m === 1 ? 12 : m - 1);
  const next = (m: number) => (m === 12 ? 1 : m + 1);
  const starts = [...set].filter((m) => !set.has(prev(m))).sort((a, b) => a - b);
  return starts
    .map((start) => {
      let end = start;
      while (set.has(next(end))) end = next(end);
      const a = names[start - 1]!;
      return start === end ? a : `${a}–${names[end - 1]}`;
    })
    .join(", ");
}

/** "A, B and C" – first `max` names, joined for a sentence. */
export function listNames(names: string[], max = 3): string {
  const list = names.slice(0, max);
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/** Trim to at most `max` characters on a word boundary, adding "…" when cut. */
export function clip(text: string, max = 200): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).replace(/[\s,.;:–-]+$/, "")}…`;
}
