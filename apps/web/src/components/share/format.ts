/**
 * Small helpers for WhatsApp-friendly share text (WhatsApp renders *bold*, _italic_, line breaks, emojis).
 */

/** *bold* – strips stray asterisks so formatting never breaks. */
export const waBold = (s: string) => `*${s.replace(/\*/g, "").trim()}*`;

/** _italic_ */
export const waItalic = (s: string) => `_${s.replace(/_/g, " ").trim()}_`;

/** One bullet per line. */
export const waBullets = (lines: string[], bullet = "•") => lines.map((l) => `${bullet} ${l}`).join("\n");

/** Assemble a message: bold title, optional intro, bullets and a closing line. Empty parts are skipped. */
export function waMessage(parts: { title?: string; intro?: string; bullets?: string[]; outro?: string }): string {
  return [
    parts.title && waBold(parts.title),
    parts.intro,
    parts.bullets?.length ? waBullets(parts.bullets) : undefined,
    parts.outro,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Text + link, without repeating the link when the text already contains it. */
export const withUrl = (text: string, url: string) => (url && !text.includes(url) ? `${text}\n\n${url}` : text);

/** WhatsApp deep link (opens the app on phones, WhatsApp Web on desktop). */
export const whatsappHref = (text: string, url = "") => `https://wa.me/?text=${encodeURIComponent(withUrl(text, url))}`;
