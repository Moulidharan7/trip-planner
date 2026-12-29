/**
 * Build-time helper: pick the strings an island needs for one language, so the island bundle never
 * includes the full multi-language i18n dictionary. Islands turn the dict into t() with lib/format makeT().
 */
import { t, MONTHS, type Lang } from "../../i18n";
import type { Dict } from "../../lib/format";

const EN = import.meta.glob<Dict>("../../i18n/locales/en/*.json", { eager: true, import: "default" });

/** Page-only keys (rendered by .astro, never needed inside islands). */
const PAGE_ONLY = ["attr.", "notFound.", "finder.home."];

/** All keys of the given feature files (e.g. ["finder", "results"]) resolved for `lang`, plus month.1–12. */
export function pickStrings(lang: Lang, features: string[], skip: string[] = PAGE_ONLY): Dict {
  const out: Dict = {};
  for (const [path, dict] of Object.entries(EN)) {
    const feature = path.split("/").pop()!.replace(/\.json$/, "");
    if (!features.includes(feature)) continue;
    for (const key of Object.keys(dict)) if (!skip.some((p) => key.startsWith(p))) out[key] = t(lang, key);
  }
  MONTHS[lang].forEach((m, i) => (out[`month.${i + 1}`] = m));
  return out;
}
