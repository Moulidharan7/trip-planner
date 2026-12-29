// Generates PNG icons + default OG image from public/icons/icon.svg (run once; outputs are committed).
import sharp from "sharp";
const svg = new URL("../public/icons/icon.svg", import.meta.url).pathname;
const out = (f) => new URL(`../public/${f}`, import.meta.url).pathname;
await sharp(svg).resize(192, 192).png().toFile(out("icons/icon-192.png"));
await sharp(svg).resize(512, 512).png().toFile(out("icons/icon-512.png"));
// maskable: icon on a padded square background
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#e8590c" } })
  .composite([{ input: await sharp(svg).resize(384, 384).png().toBuffer(), gravity: "center" }])
  .png().toFile(out("icons/icon-512-maskable.png"));
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#fffbf5"/><rect x="0" y="560" width="1200" height="70" fill="#e8590c"/><text x="80" y="260" font-family="Arial, sans-serif" font-size="96" font-weight="700" fill="#e8590c">Kahaan Chalein?</text><text x="80" y="360" font-family="Arial, sans-serif" font-size="44" fill="#1c1917">Trips that fit your days, group and season.</text><text x="80" y="430" font-family="Arial, sans-serif" font-size="36" fill="#78716c">Free · Honest · No bookings · India-first</text></svg>`;
await sharp(Buffer.from(og)).jpeg({ quality: 82 }).toFile(out("og-default.jpg"));
await sharp(Buffer.from(og)).png().toFile(out("og-default.png"));
console.log("icons + og generated");
