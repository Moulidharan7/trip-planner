/**
 * Build-time helper (use in .astro frontmatter only): pick auth strings by key prefix for one language,
 * so islands get a small dict instead of the full i18n bundle.
 */
import { t, type Lang } from "../../i18n";
import en from "../../i18n/locales/en/auth.json";

export function authStrings(lang: Lang, prefixes: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(en)) if (prefixes.some((p) => key.startsWith(p))) out[key] = t(lang, key);
  return out;
}

/** Strings for the header AccountButton. */
export const accountButtonStrings = (lang: Lang) => authStrings(lang, ["auth.button."]);
