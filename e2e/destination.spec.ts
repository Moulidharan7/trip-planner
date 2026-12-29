/** Destination page: live weather (mocked) renders or stays out of the way; "Report a problem" → feedback. */
import { expect, open, test, waitForHydration } from "./fixtures";

test("weather widget renders from the (mocked) API", async ({ page }) => {
  await open(page, "/d/coorg");
  await expect(page.getByRole("heading", { level: 1, name: "Coorg" })).toBeVisible();
  // the island hydrates when visible
  await page.getByRole("heading", { name: "When to go" }).scrollIntoViewIfNeeded();
  const weather = page.getByRole("region", { name: /Weather – next 5 days/ });
  await expect(weather).toBeVisible();
  await expect(weather.getByRole("listitem")).toHaveCount(5);
  await expect(weather.getByText("Today")).toBeVisible();
  await expect(weather.getByRole("img", { name: "Rain" })).toBeVisible();
});

test("weather widget is absent (without errors) when the API is down", async ({ page }) => {
  await page.route("**/api/weather?*", (route) => route.fulfill({ status: 503, json: { error: { code: "down" } } }));
  const call = page.waitForRequest("**/api/weather?*");
  await open(page, "/d/coorg");
  await page.getByRole("heading", { name: "When to go" }).scrollIntoViewIfNeeded();
  await call;
  await expect(page.getByRole("heading", { name: "Places to see" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Weather – next 5 days/ })).toHaveCount(0);
});

test("report a problem opens feedback and sends it", async ({ page }) => {
  await open(page, "/d/coorg");
  await page.getByRole("article").getByRole("link", { name: /Report a problem/ }).click();

  await expect(page).toHaveURL(/\/feedback\/?\?/);
  await waitForHydration(page);
  await expect(page.getByRole("heading", { name: "Tell us what to fix" })).toBeVisible();
  const message = page.getByLabel("Your message");
  await expect(message).toHaveValue(/Coorg/); // prefilled subject
  await expect(page.getByRole("radio", { name: "Wrong or outdated info" })).toBeChecked();
  await message.fill("Coorg (coorg): e2e smoke test – please ignore.");
  await page.getByRole("button", { name: "Send feedback" }).click();

  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
});
