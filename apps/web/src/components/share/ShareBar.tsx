/**
 * CONTRACT (owned by the share worker): share buttons – WhatsApp (formatted text), native Web Share
 * (with a canvas-generated card image as a file where supported), copy link, copy text.
 */
export interface ShareCard {
  title: string;
  subtitle: string;
  badge?: string; // e.g. "92% match"
  photoUrl?: string; // Commons thumbnail; must be drawn with crossOrigin="anonymous"
}
export interface ShareBarProps {
  lang: "en" | "hi" | "ta";
  title: string;
  /** Plain text formatted for WhatsApp (emojis, line breaks, *bold*). */
  text: string;
  url: string;
  card?: ShareCard;
}
export default function ShareBar(props: ShareBarProps) {
  return <a class="underline" href={`https://wa.me/?text=${encodeURIComponent(props.text + "\n" + props.url)}`}>WhatsApp</a>;
}
