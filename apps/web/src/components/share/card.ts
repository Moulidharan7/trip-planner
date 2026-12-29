/**
 * Share card image drawn in the browser (1080×1350, Instagram/WhatsApp-status friendly portrait).
 * Brand colours, title, subtitle (may contain line breaks), optional badge and photo, footer with site URL.
 * Works offline: without a photo (or if it fails to load / taints the canvas) a drawn hills banner is used.
 */
import type { ShareCard } from "./ShareBar";

export const CARD_W = 1080;
export const CARD_H = 1350;
// Trippick palette (mirrors the theme tokens in styles/global.css)
const BRAND = "#0d5c63";
const BRAND_DARK = "#083e45";
const NIGHT = "#072f35";
const ACCENT = "#f2a33a";
const PAPER = "#f8f5ef";
const INK = "#142027";
const MUTED = "#5a6570";
const FONT = `"Plus Jakarta Sans Variable", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Tamil", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const BANNER_H = 560;
const PAD = 72;

export interface CardLabels {
  /** Brand name shown top-left, e.g. "Trippick" */
  brand: string;
  /** Footer line under the URL, e.g. "Free India trip finder". */
  tagline: string;
  /** Site URL shown in the footer (protocol is stripped). */
  url: string;
}

/** Render the card to a PNG blob. Resolves null if canvas is unavailable. Never throws. */
export async function renderCard(card: ShareCard, labels: CardLabels): Promise<Blob | null> {
  try {
    if (typeof document === "undefined") return null;
    await Promise.race([document.fonts?.ready, sleep(800)]).catch(() => undefined);
    const photo = card.photoUrl ? await loadImage(card.photoUrl, 4000).catch(() => null) : null;
    if (photo) {
      const blob = await draw(card, labels, photo).catch(() => null); // tainted canvas → SecurityError
      if (blob) return blob;
    }
    return await draw(card, labels, null);
  } catch {
    return null;
  }
}

async function draw(card: ShareCard, labels: CardLabels, photo: HTMLImageElement | null): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Banner: photo (cover-cropped) or drawn hills.
  if (photo) {
    const scale = Math.max(CARD_W / photo.naturalWidth, BANNER_H / photo.naturalHeight);
    const w = photo.naturalWidth * scale;
    const h = photo.naturalHeight * scale;
    ctx.drawImage(photo, (CARD_W - w) / 2, (BANNER_H - h) / 2, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0, "rgba(7,47,53,0.5)");
    g.addColorStop(1, "rgba(7,47,53,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, 200);
  } else {
    drawHills(ctx);
  }

  // Brand pill (top-left).
  ctx.font = `700 40px ${FONT}`;
  const bw = ctx.measureText(labels.brand).width + 56;
  roundRect(ctx, PAD - 8, 56, bw, 72, 36);
  ctx.fillStyle = "rgba(248,245,239,0.95)";
  ctx.fill();
  ctx.fillStyle = BRAND_DARK;
  ctx.textBaseline = "middle";
  ctx.fillText(labels.brand, PAD + 20, 93);

  // Badge overlapping the banner edge.
  let y = BANNER_H + 64;
  if (card.badge) {
    ctx.font = `700 44px ${FONT}`;
    const text = fit(ctx, card.badge, CARD_W - 2 * PAD - 64);
    const w = ctx.measureText(text).width + 64;
    roundRect(ctx, PAD, BANNER_H - 46, w, 92, 46);
    ctx.fillStyle = ACCENT;
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(text, PAD + 32, BANNER_H);
    y = BANNER_H + 110;
  }

  // Title (up to 3 lines) and subtitle (up to 7 lines, honours \n).
  ctx.textBaseline = "top";
  ctx.fillStyle = INK;
  ctx.font = `800 76px ${FONT}`;
  const titleLines = wrap(ctx, card.title, CARD_W - 2 * PAD, 3);
  for (const line of titleLines) {
    ctx.fillText(line, PAD, y);
    y += 92;
  }
  y += 16;
  ctx.fillStyle = MUTED;
  ctx.font = `500 42px ${FONT}`;
  const footerTop = CARD_H - 170;
  const subLines = card.subtitle.split("\n").flatMap((p) => wrap(ctx, p, CARD_W - 2 * PAD, 3));
  const maxSub = Math.max(0, Math.floor((footerTop - 30 - y) / 60));
  for (const [i, line] of subLines.slice(0, maxSub).entries()) {
    const last = i === maxSub - 1 && subLines.length > maxSub;
    ctx.fillText(last ? fit(ctx, `${line} …`, CARD_W - 2 * PAD) : line, PAD, y);
    y += 60;
  }

  // Footer bar with the site URL (deep teal gradient).
  const fg = ctx.createLinearGradient(0, footerTop, CARD_W, CARD_H);
  fg.addColorStop(0, BRAND);
  fg.addColorStop(1, NIGHT);
  ctx.fillStyle = fg;
  ctx.fillRect(0, footerTop, CARD_W, CARD_H - footerTop);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.font = `700 48px ${FONT}`;
  ctx.fillText(fit(ctx, labels.url.replace(/^https?:\/\//, "").replace(/\/$/, ""), CARD_W - 2 * PAD), PAD, footerTop + 62);
  ctx.font = `500 34px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillText(fit(ctx, labels.tagline, CARD_W - 2 * PAD), PAD, footerTop + 118);

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => resolve(b), "image/png");
    } catch (e) {
      reject(e); // SecurityError when a cross-origin photo tainted the canvas
    }
  });
}

/** Offline banner: teal dusk sky, saffron sun and layered hills. */
function drawHills(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, BANNER_H);
  sky.addColorStop(0, "#14808b");
  sky.addColorStop(1, "#0a4950");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, CARD_W, BANNER_H);
  const halo = ctx.createRadialGradient(780, 250, 60, 780, 250, 220);
  halo.addColorStop(0, "rgba(242,163,58,0.4)");
  halo.addColorStop(1, "rgba(242,163,58,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, CARD_W, BANNER_H);
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.arc(780, 250, 90, 0, Math.PI * 2);
  ctx.fill();
  const layers: [string, number, number, number][] = [
    ["#127380", 330, 120, 0.9],
    [BRAND, 400, 90, 1.7],
    [NIGHT, 470, 70, 2.6],
  ];
  for (const [color, base, amp, freq] of layers) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, BANNER_H);
    for (let x = 0; x <= CARD_W; x += 20) {
      const t = (x / CARD_W) * Math.PI * freq;
      ctx.lineTo(x, base - Math.abs(Math.sin(t + freq)) * amp);
    }
    ctx.lineTo(CARD_W, BANNER_H);
    ctx.closePath();
    ctx.fill();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Word-wrap to maxWidth; the last allowed line is ellipsised. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines.map((l) => fit(ctx, l, maxWidth));
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = fit(ctx, `${kept[maxLines - 1]} …`, maxWidth);
  return kept;
}

/** Truncate a single line with "…" so it fits maxWidth. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function loadImage(src: string, timeoutMs: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    const timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error("load"));
    };
    img.src = src;
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
