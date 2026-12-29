// Generates PNG icons + default OG image from public/icons/icon.svg (run once; outputs are committed).
// The SVG's first <rect> is the rounded background; everything after it is the artwork.
import { readFileSync } from "node:fs";
import sharp from "sharp";

const NIGHT = "#072f35"; // matches --color-night
const PNG = { compressionLevel: 9, palette: true, quality: 95, effort: 10 }; // quantised: ~3x smaller
const svgPath = new URL("../public/icons/icon.svg", import.meta.url).pathname;
const out = (f) => new URL(`../public/${f}`, import.meta.url).pathname;
const svg = readFileSync(svgPath, "utf8");
const body = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
const defs = body.match(/<defs>.*?<\/defs>/s)?.[0] ?? "";
// full-bleed background (same fills as the rounded rects, without the corner radius)
const fullBleed = body.replace(defs, "").replace(/(<rect[^>]*?)\s+rx="\d+"/g, "$1");
const art = body.replace(defs, "").replace(/<rect[^>]*\/>/g, "");

await sharp(svgPath).resize(192, 192).png(PNG).toFile(out("icons/icon-192.png"));
await sharp(svgPath).resize(512, 512).png(PNG).toFile(out("icons/icon-512.png"));
// iOS rounds corners itself – give it the square, full-bleed version
const square = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${fullBleed}</svg>`;
await sharp(Buffer.from(square)).resize(180, 180).png(PNG).toFile(out("icons/apple-touch-icon.png"));

// maskable: full-bleed background, artwork scaled into the 80% safe zone (Android crops to circle/squircle)
const bg = (fullBleed.match(/<rect[^>]*\/>/g) ?? []).join("");
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${bg}<g transform="translate(61.44 66) scale(.76)">${art}</g></svg>`;
await sharp(Buffer.from(maskable)).resize(512, 512).png(PNG).toFile(out("icons/icon-512-maskable.png"));

// OG / link-preview image: deep teal, gold glow, soft hills, icon + wordmark + tagline
const FONT = "'Avenir Next', 'Helvetica Neue', Arial, sans-serif";
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
  <linearGradient id="ogbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f6670"/><stop offset=".5" stop-color="#0a4950"/><stop offset="1" stop-color="${NIGHT}"/></linearGradient>
  <radialGradient id="glow" cx=".15" cy="0" r=".8"><stop offset="0" stop-color="#ffffff" stop-opacity=".14"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
  <radialGradient id="halo"><stop offset=".45" stop-color="#f2a33a" stop-opacity=".35"/><stop offset="1" stop-color="#f2a33a" stop-opacity="0"/></radialGradient>
  ${defs.replace(/<\/?defs>/g, "")}
</defs>
<rect width="1200" height="630" fill="url(#ogbg)"/>
<rect width="1200" height="630" fill="url(#glow)"/>
<circle cx="1020" cy="150" r="130" fill="url(#halo)"/>
<circle cx="1020" cy="150" r="58" fill="#f2a33a"/>
<path d="M0 520 C 180 430 300 470 420 430 S 700 330 860 400 S 1100 360 1200 380 V630 H0Z" fill="#0d5c63" opacity=".55"/>
<path d="M0 580 C 220 500 380 540 560 500 S 900 450 1200 500 V630 H0Z" fill="${NIGHT}" opacity=".85"/>
<g transform="translate(90 135) scale(.56)">${body.replace(defs, "")}</g>
<text x="410" y="265" font-family="${FONT}" font-size="124" font-weight="700" fill="#ffffff" letter-spacing="-3">Trippick</text>
<text x="414" y="335" font-family="${FONT}" font-size="38" font-weight="500" fill="#e6f1f0">Trips that fit your days, group and season.</text>
<text x="92" y="560" font-family="${FONT}" font-size="30" font-weight="600" fill="#f2a33a" letter-spacing="1">Free · Honest · No bookings · India-first</text>
</svg>`;
await sharp(Buffer.from(og)).jpeg({ quality: 84 }).toFile(out("og-default.jpg"));
await sharp(Buffer.from(og)).png(PNG).toFile(out("og-default.png"));
console.log("icons + og generated");
