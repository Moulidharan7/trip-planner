/** Static content pages with small interactive parts: long weekends and the festival calendar. */
import { expect, open, test } from "./fixtures";

test("long weekends list 2027 windows and lead to long-weekend results", async ({ page }) => {
  await open(page, "/long-weekends");
  await expect(page.getByRole("heading", { level: 1, name: /2027/ })).toBeVisible();

  // first window that is still in the future (past ones have no action)
  const find = page.getByRole("button", { name: /Find trips for these \d+ days/ }).first();
  await expect(find).toBeVisible();
  await find.click();
  await page.getByRole("combobox", { name: /Where will you start from/ }).selectOption({ label: "Bengaluru" });

  await expect(page).toHaveURL(/\/results\/?\?.*lw=1/);
  const url = new URL(page.url());
  expect(url.searchParams.get("c")).toBe("bengaluru");
  await expect(page.getByRole("heading", { name: /places fit your trip/ })).toBeVisible();
  await expect(page.getByText("Long weekend", { exact: true })).toBeVisible();
});

test("festival month filter changes the count", async ({ page }) => {
  await open(page, "/festivals");
  const count = page.getByText(/^Showing \d+ of \d+ festivals$/);
  await expect(count).toBeVisible();
  const total = Number((await count.textContent())!.match(/of (\d+)/)![1]);
  expect(total).toBeGreaterThan(5);
  await expect(count).toHaveText(`Showing ${total} of ${total} festivals`);

  await page.getByRole("combobox", { name: /^Month/ }).selectOption("10");
  await expect(count).not.toHaveText(`Showing ${total} of ${total} festivals`);
  const shown = Number((await count.textContent())!.match(/Showing (\d+)/)![1]);
  expect(shown).toBeLessThan(total);
  expect(shown).toBeGreaterThan(0);
  await expect(page).toHaveURL(/[?&]m=10/);
  await expect(page.getByRole("heading", { level: 2, name: /October/ })).toBeVisible();
});
