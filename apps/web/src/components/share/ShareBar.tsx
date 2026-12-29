/**
 * CONTRACT (owned by the share worker): share buttons – WhatsApp (formatted text), native Web Share
 * (with a canvas-generated card image as a file where supported), copy link, copy text.
 *
 * - WhatsApp is a plain link (works without JS and on desktop via WhatsApp Web).
 * - "Share" appears only where `navigator.share` exists. The card PNG is generated in idle time after
 *   mount (never on the click path, so the share sheet keeps its user-activation) and attached when
 *   `navigator.canShare({ files })` allows it; otherwise text + link are shared.
 * - Copy buttons use the Clipboard API with a textarea fallback.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../i18n";
import { renderCard } from "./card";
import { whatsappHref, withUrl } from "./format";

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

type Status = "" | "copiedLink" | "copiedText" | "copyFailed" | "shareFailed";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors";

export default function ShareBar(props: ShareBarProps) {
  const { lang, title, text, url, card } = props;
  const [canShare, setCanShare] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("");
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);

  // Pre-render the card image in idle time whenever its content changes (debounced).
  const cardKey = card ? JSON.stringify([card, url, lang]) : "";
  useEffect(() => {
    setFile(null);
    if (!card || typeof navigator === "undefined" || typeof navigator.canShare !== "function") return;
    let cancelled = false;
    const run = async () => {
      const blob = await renderCard(card, {
        brand: t(lang, "app.name"),
        tagline: t(lang, "share.cardTagline"),
        url: safeOrigin(url),
      });
      if (cancelled || !blob) return;
      const f = new File([blob], "kahaan-chalein.png", { type: "image/png" });
      try {
        if (navigator.canShare({ files: [f] })) setFile(f);
      } catch {
        /* canShare can throw on old browsers – share without the image */
      }
    };
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    const handle = setTimeout(() => (ric ? ric(() => void run(), { timeout: 2000 }) : void run()), 400);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [cardKey]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const flash = (s: Status) => {
    setStatus(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(""), 2500);
  };

  const copy = async (value: string, ok: Status) => flash((await copyToClipboard(value)) ? ok : "copyFailed");

  const share = async () => {
    const full = withUrl(text, url);
    try {
      if (file) {
        // Many apps drop `url` when files are attached, so the link also goes in the text.
        await navigator.share({ files: [file], title, text: full });
      } else {
        await navigator.share({ title, text, url });
      }
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return; // user closed the sheet
      try {
        await navigator.share({ title, text, url });
      } catch (e2) {
        if ((e2 as DOMException)?.name === "AbortError") return;
        await copy(full, "copiedText");
      }
    }
  };

  return (
    <div class="not-prose">
      <div class="flex flex-wrap gap-2" role="group" aria-label={t(lang, "share.label")}>
        <a
          class={`${btn} bg-[#25D366] text-ink hover:bg-[#1ebe5b]`}
          href={whatsappHref(text, url)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsAppIcon />
          {t(lang, "share.whatsapp")}
        </a>
        {canShare && (
          <button type="button" class={`${btn} bg-brand-dark text-white hover:bg-brand`} onClick={share}>
            <ShareIcon />
            {t(lang, file ? "share.shareImage" : "share.share")}
          </button>
        )}
        <button
          type="button"
          class={`${btn} border border-stone-300 bg-white text-ink hover:bg-stone-50`}
          onClick={() => copy(url, "copiedLink")}
        >
          <LinkIcon />
          {t(lang, "share.copyLink")}
        </button>
        <button
          type="button"
          class={`${btn} border border-stone-300 bg-white text-ink hover:bg-stone-50`}
          onClick={() => copy(withUrl(text, url), "copiedText")}
        >
          <CopyIcon />
          {t(lang, "share.copyText")}
        </button>
      </div>
      <p class="mt-2 min-h-5 text-sm text-leaf" role="status" aria-live="polite">
        {status && t(lang, `share.${status}`)}
      </p>
    </div>
  );
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

async function copyToClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

const icon = { width: 18, height: 18, viewBox: "0 0 24 24", "aria-hidden": true } as const;

function WhatsAppIcon() {
  return (
    <svg {...icon} fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z" />
    </svg>
  );
}
function ShareIcon() {
  return (
    <svg {...icon} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
    </svg>
  );
}
function LinkIcon() {
  return (
    <svg {...icon} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </svg>
  );
}
function CopyIcon() {
  return (
    <svg {...icon} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}
