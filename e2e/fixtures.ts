/**
 * Shared Playwright fixtures for the smoke suite.
 * - Every context is hermetic: requests to other hosts (Wikimedia photos, map tiles) never leave the
 *   machine, and GET /api/weather returns a fixed 5-day forecast unless a test overrides it.
 * - Every page fails its test on an uncaught page error (`pageerror`).
 */
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

/** Empty 1×1 image, served for blocked external images (Wikimedia photos) so <img> elements still load. */
const PIXEL = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

/** A deterministic MET-style forecast starting today (IST), as returned by our Worker. */
export function fakeForecast() {
  const start = Date.now() + 330 * 60_000;
  const symbols = ["clearsky", "partlycloudy", "rain", "cloudy", "fair"];
  return {
    days: symbols.map((symbol, i) => ({
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      min: 14 + i,
      max: 24 + i,
      rainMm: symbol === "rain" ? 6 : 0,
      symbol,
    })),
  };
}

/** Block external hosts and mock the weather API for every page in this context. */
export async function hermetic(context: BrowserContext): Promise<void> {
  await context.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) =>
      route.request().resourceType() === "image"
        ? route.fulfill({ status: 200, contentType: "image/svg+xml", body: PIXEL })
        : route.abort("blockedbyclient"),
  );
  await context.route("**/api/weather?*", (route) => route.fulfill({ json: fakeForecast() }));
}

/** Collect uncaught errors of a page; call the returned function at the end to assert none happened. */
export function watchErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${e.name}: ${e.message}`));
  return () => expect(errors, "uncaught page errors").toEqual([]);
}

/**
 * Wait until every eager island (client:load / client:idle) has hydrated, so typing and tapping reach
 * Preact instead of the static HTML. Astro removes the `ssr` attribute from <astro-island> when done.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    [...document.querySelectorAll("astro-island")]
      .filter((el) => ["load", "idle"].includes(el.getAttribute("client") ?? ""))
      .every((el) => !el.hasAttribute("ssr")),
  );
}

/** page.goto + waitForHydration. */
export async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await waitForHydration(page);
}

/** The page must not scroll sideways (checked at the 360 px mobile viewport). */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `page is ${scroll}px wide in a ${client}px viewport`).toBeLessThanOrEqual(client);
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await hermetic(context);
    await use(context);
  },
  page: async ({ page }, use) => {
    const check = watchErrors(page);
    await use(page);
    check();
  },
});

export { expect };
