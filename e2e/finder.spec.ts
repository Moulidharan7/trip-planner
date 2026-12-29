/** Home finder: 3-tap form, natural-language box and town search all lead to ranked results. */
import { expect, expectNoHorizontalScroll, open, test } from "./fixtures";

test("finder → results → destination plan @desktop", async ({ page }) => {
  await open(page, "/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoHorizontalScroll(page);

  const city = page.getByRole("combobox", { name: /Starting from/ });
  await city.fill("beng");
  await page.getByRole("option", { name: /^Bengaluru/ }).first().click();
  await expect(city).toHaveValue("Bengaluru");

  await page.getByRole("button", { name: "Weekend", exact: true }).click();
  await page.getByRole("button", { name: "Family", exact: true }).click();
  await page.getByRole("button", { name: /Find trips/ }).click();

  await expect(page).toHaveURL(/\/results\/?\?.*c=bengaluru/);
  await expect(page).toHaveURL(/[?&]d=2(&|$)/);
  await expect(page.getByRole("heading", { name: /places fit your trip/ })).toBeVisible();
  const matches = page.getByText(/^\d+% match$/);
  await expect(matches.nth(4)).toBeVisible(); // at least 5 ranked cards
  await expectNoHorizontalScroll(page);

  await page.getByRole("link", { name: /See plan/ }).first().click();
  await expect(page).toHaveURL(/\/d\/[\w-]+\/?\?.*c=bengaluru/);
  await expect(page.getByRole("heading", { name: "Your trip from Bengaluru" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Day-by-day plan" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Travel options" })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("natural-language box fills the query", async ({ page }) => {
  await open(page, "/");
  const box = page.getByRole("searchbox", { name: "Describe your trip in one line" });
  await box.fill("chennai 3 days beach");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/results\/?\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get("c")).toBe("chennai");
  expect(url.searchParams.get("d")).toBe("3");
  await expect(page.getByRole("heading", { name: /places fit your trip/ })).toBeVisible();
});

test("town search starts from Whitefield", async ({ page }) => {
  await open(page, "/");
  const city = page.getByRole("combobox", { name: /Starting from/ });
  await city.fill("whitef");
  // towns come from /data/places.json, fetched lazily after 2 typed letters
  await page.getByRole("option", { name: /^Whitefield/ }).first().click();
  await expect(city).toHaveValue(/Whitefield/);
  await page.getByRole("button", { name: /Find trips/ }).click();

  await expect(page).toHaveURL(/\/results\/?\?.*n=Whitefield/);
  await expect(page.getByRole("heading", { name: /places fit your trip/ })).toBeVisible();
  await expect(page.getByRole("main").getByText(/Whitefield/).first()).toBeVisible();
});
