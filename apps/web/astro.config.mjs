// @ts-check
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import AstroPWA from "@vite-pwa/astro";

const SITE = process.env.SITE_URL ?? "https://trippick.kc-api.workers.dev";

export default defineConfig({
  site: SITE,
  output: "static",
  trailingSlash: "ignore",
  integrations: [
    preact(),
    sitemap({ filter: (page) => !page.includes("/dev/") }),
    AstroPWA({
      registerType: "autoUpdate",
      manifest: false, // we ship public/manifest.webmanifest ourselves
      workbox: {
        navigateFallback: "/offline",
        globPatterns: ["**/*.{css,js,svg,png,webp,woff2,json}"],
        // the 1 MB MapLibre chunk is only useful online (tiles need network) – load it on demand
        // MapLibre (1 MB) and the town list (~240 KB gz) load on demand, not on service-worker install
        globIgnores: ["**/maplibre-gl*.{js,css}", "**/data/places.json"],
        runtimeCaching: [
          {
            // destination & other HTML pages: network first, fall back to cache (offline saved trips)
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkFirst",
            options: { cacheName: "pages", expiration: { maxEntries: 200 } },
          },
          {
            urlPattern: ({ url }) => url.pathname === "/data/places.json",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "places" },
          },
          {
            urlPattern: /^https:\/\/(upload|thumb)\.wikimedia\.org\//,
            handler: "CacheFirst",
            options: { cacheName: "photos", expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
        ],
      },
    }),
  ],
  // cast: @tailwindcss/vite and astro bundle different vite type versions
  vite: { plugins: [/** @type {any} */ (tailwindcss())] },
});
