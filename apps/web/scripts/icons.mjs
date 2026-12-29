// Generates PNG icons + default OG image from public/icons/icon.svg (run once; outputs are committed).
import { readFileSync } from "node:fs";
import sharp from "sharp";
const svgPath = new URL("../public/icons/icon.svg", import.meta.url).pathname;
const out = (f) => new URL(`../public/${f}`, import.meta.url).pathname;
const svg = readFileSync(svgPath, "utf8");
await sharp(svgPath).resize(192, 192).png().toFile(out("icons/icon-192.png"));
await sharp(svgPath).resize(512, 512).png().toFile(out("icons/icon-512.png"));
await sharp(svgPath).resize(180, 180).flatten({ background: "#e8590c" }).png().toFile(out("icons/apple-touch-icon.png"));
// maskable: full-bleed background, artwork inside the 80% safe zone (Android crops to circle/squircle)
const inner = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "").replace(/<rect[^>]*\/>/, "");
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a3d"/><stop offset="1" stop-color="#d9480f"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/><g transform="translate(76.8 76.8) scale(.7)">${inner.replace(/<defs>.*?<\/defs>/, "")}</g></svg>`;
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile(out("icons/icon-512-maskable.png"));
// OG / link-preview image
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#fffbf5"/><rect x="0" y="560" width="1200" height="70" fill="#e8590c"/>
<g transform="translate(80 130) scale(.5)">${svg.replace(/<svg[^>]*>/, "").replace("</svg>", "")}</g>
<text x="370" y="270" font-family="Arial, sans-serif" font-size="110" font-weight="700" fill="#e8590c">Trippick</text>
<text x="374" y="340" font-family="Arial, sans-serif" font-size="40" fill="#1c1917">Trips that fit your days, group and season.</text>
<text x="80" y="480" font-family="Arial, sans-serif" font-size="36" fill="#78716c">Free · Honest · No bookings · India-first</text></svg>`;
await sharp(Buffer.from(og)).jpeg({ quality: 82 }).toFile(out("og-default.jpg"));
await sharp(Buffer.from(og)).png().toFile(out("og-default.png"));
console.log("icons + og generated");
