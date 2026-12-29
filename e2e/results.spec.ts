/** Results page: list ⇄ Weekend Map toggle. */
import { expect, expectNoHorizontalScroll, open, test } from "./fixtures";

test("results map toggle shows the map with dots", async ({ page }) => {
  await open(page, "/results?c=bengaluru&d=2");
  await expect(page.getByRole("heading", { name: /places fit your trip/ })).toBeVisible();

  const views = page.getByRole("group", { name: "Show results as" });
  await views.getByRole("button", { name: /Map/ }).click();
  await expect(views.getByRole("button", { name: /Map/ })).toHaveAttribute("aria-pressed", "true");

  const map = page.getByRole("group", { name: /Map of getaways from Bengaluru/ });
  await expect(map).toBeVisible();
  const dots = map.getByRole("button");
  await expect(dots.first()).toBeVisible();
  expect(await dots.count()).toBeGreaterThanOrEqual(5);
  await expectNoHorizontalScroll(page);

  // tapping a dot jumps back to that place in the list (dispatch: dots may overlap, whatever the ranking)
  await dots.first().dispatchEvent("click");
  await expect(views.getByRole("button", { name: /List/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/^\d+% match$/).first()).toBeVisible();
});
