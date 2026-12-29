// @ts-check
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import AstroPWA from "@vite-pwa/astro";

const SITE = process.env.SITE_URL ?? "https://trippick.kc-api.workers.dev";

/** Dev-only pages (map demo at /dev/map): injected for `astro dev` only, so they never ship. */
const devPages = {
  name: "trippick-dev-pages",
  hooks: {
    /** @param {{ command: string, injectRoute: (r: { pattern: string, entrypoint: string }) => void }} opts */
    "astro:config:setup": ({ command, injectRoute }) => {
      if (command === "dev") injectRoute({ pattern: "/dev/map", entrypoint: "./src/pages/dev/_map.astro" });
    },
  },
};

export default defineConfig({
  site: SITE,
  output: "static",
  trailingSlash: "ignore",
  integrations: [
    devPages,
    preact(),
    sitemap({ filter: (page) => !/\/(dev|compare|results|saved|account|signin)\b/.test(page) }),
    AstroPWA({
      registerType: "autoUpdate",
      manifest: false, // we ship public/manifest.webmanifest ourselves
      workbox: {
        // No navigateFallback (that would serve one HTML for every navigation, SPA-style). Pages are
        // NetworkFirst; when offline and not cached, the precached /offline page is shown instead.
        navigateFallback: null,
        globPatterns: ["**/*.{css,js,svg,png,webp,woff2,json}", "offline/index.html"],
        // MapLibre (1 MB) and the town list (~240 KB gz) load on demand, not on service-worker install
        globIgnores: ["**/maplibre-gl*.{js,css}", "**/data/places.json"],
        runtimeCaching: [
          {
            // destination & other HTML pages: network first, fall back to cache (offline saved trips)
            // (never /api/* – sign-in callbacks and magic links must always hit the network)
            urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/api/"),
            handler: "NetworkFirst",
            options: {
              cacheName: "pages",
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 200 },
              precacheFallback: { fallbackURL: "offline" },
            },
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
