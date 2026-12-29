/**
 * Playwright smoke tests against the PRODUCTION build: `pnpm build && pnpm e2e`.
 * The web server (e2e/serve.sh) is `wrangler dev` serving apps/web/dist + /api/* with a fresh LOCAL D1.
 * Locally, set E2E_CHANNEL=chrome to use the installed Google Chrome instead of Playwright's Chromium.
 */
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 8791);
// "localhost" (not 127.0.0.1): WebAuthn needs a domain as relying-party id, and it is a secure context.
const baseURL = `http://localhost:${PORT}`;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : 4,
  reporter: CI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    channel: process.env.E2E_CHANNEL || undefined,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    // Off by default (faster, and page.route sees every request); the offline test turns it on.
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "mobile-360",
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 360, height: 780 },
        deviceScaleFactor: 2,
      },
    },
    {
      // one desktop pass over the main flow is enough
      name: "desktop",
      grep: /@desktop/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "bash e2e/serve.sh",
    url: `${baseURL}/api/health`,
    env: { E2E_PORT: String(PORT) },
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
