/** PWA offline mode: visited pages reload from the service-worker cache; unvisited ones show /offline. */
import { expect, open, test } from "./fixtures";

test.use({ serviceWorkers: "allow" });

test("visited destination works offline; unvisited page shows the offline page", async ({ page, context }) => {
  await open(page, "/");
  // wait until the service worker is installed and controls this page (autoUpdate → clientsClaim)
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
    }
  });

  await open(page, "/d/coorg");
  await expect(page.getByRole("heading", { level: 1, name: "Coorg" })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Coorg" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Places to see" })).toBeVisible();

  await open(page, "/d/munnar");
  await expect(page.getByRole("heading", { level: 1, name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open saved trips" })).toBeVisible();
  await context.setOffline(false);
});
