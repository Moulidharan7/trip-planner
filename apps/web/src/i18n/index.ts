/**
 * Tiny i18n layer. URLs: / (en), /hi/, /ta/.
 * - Strings live in locales/<lang>/<feature>.json (flat keys, {param} placeholders).
 *   One file per feature so parallel work never conflicts; all files are merged at build time.
 * - Missing hi/ta keys fall back to English, so adding a feature never breaks a language.
 * - Engine messages (Msg {code, params}) are translated with the same t().
 */

export const LANGS = ["en", "hi", "ta"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_NAMES: Record<Lang, string> = { en: "English", hi: "हिन्दी", ta: "தமிழ்" };

type Dict = Record<string, string>;
const files = import.meta.glob<Dict>("./locales/*/*.json", { eager: true, import: "default" });
const DICTS: Record<Lang, Dict> = { en: {}, hi: {}, ta: {} };
for (const [path, dict] of Object.entries(files)) {
  const lang = path.split("/")[2] as Lang;
  if (DICTS[lang]) Object.assign(DICTS[lang], dict);
}

export function t(lang: Lang, key: string, params?: Record<string, string | number>): string {
  const s = DICTS[lang][key] ?? (DICTS.en as Dict)[key] ?? key;
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

/** Translator bound to a language – pass to islands as a prop-free helper via `useT(lang)`. */
export const useT = (lang: Lang) => (key: string, params?: Record<string, string | number>) => t(lang, key, params);

/** Prefix a path with the language segment: href("/long-weekends", "hi") → "/hi/long-weekends". */
export function href(path: string, lang: Lang): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return lang === "en" ? p : `/${lang}${p === "/" ? "" : p}`;
}

export function langFromParam(param: string | undefined): Lang {
  return param === "hi" || param === "ta" ? param : "en";
}

/** getStaticPaths helper for pages under src/pages/[...lang]/ */
export function langPaths() {
  return LANGS.map((l) => ({ params: { lang: l === "en" ? undefined : l } }));
}

export const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुला", "अग", "सित", "अक्टू", "नव", "दिस"],
  ta: ["ஜன", "பிப்", "மார்", "ஏப்", "மே", "ஜூன்", "ஜூலை", "ஆக", "செப்", "அக்", "நவ", "டிச"],
};
