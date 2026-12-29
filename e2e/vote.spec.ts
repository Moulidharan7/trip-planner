/** Group vote end to end: shortlist on results → create poll → vote from a second browser → tally. */
import { expect, hermetic, open, test, waitForHydration, watchErrors } from "./fixtures";

test("create a poll, vote in a second context, see the tally", async ({ page, browser }, testInfo) => {
  await open(page, "/results?c=bengaluru&d=2");
  const add = page.getByRole("button", { name: /to the group vote$/ });
  await add.nth(0).click();
  await add.nth(1).click();
  await expect(add.nth(0)).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("link", { name: /Vote with friends \(2\)/ }).click();
  await expect(page).toHaveURL(/\/vote\/new/);
  await waitForHydration(page);
  await expect(page.getByRole("group", { name: /Places \(2\/5\)/ })).toBeVisible();
  // add a third place from the picker
  await page.getByRole("combobox", { name: /^Add a place/ }).selectOption({ index: 1 });
  await expect(page.getByRole("group", { name: /Places \(3\/5\)/ })).toBeVisible();
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha");
  await page.getByRole("button", { name: /Create vote/ }).click();

  await expect(page.getByRole("heading", { name: /Your vote is ready/ })).toBeVisible();
  const voteHref = await page.getByRole("link", { name: "Open the vote" }).getAttribute("href");
  expect(voteHref).toMatch(/\/vote\/?\?id=/);

  // a friend opens the link in their own browser
  const u = testInfo.project.use;
  const friend = await browser.newContext({
    baseURL: u.baseURL,
    viewport: u.viewport,
    deviceScaleFactor: u.deviceScaleFactor,
    isMobile: u.isMobile,
    hasTouch: u.hasTouch,
    userAgent: u.userAgent,
    locale: u.locale,
    timezoneId: u.timezoneId,
    serviceWorkers: "block",
  });
  try {
    await hermetic(friend);
    const fp = await friend.newPage();
    const check = watchErrors(fp);
    await open(fp, voteHref!);
    await expect(fp.getByText("Started by Asha", { exact: false })).toBeVisible();
    await fp.getByRole("button", { name: /^Thumbs up for/ }).first().click();
    await fp.getByRole("textbox", { name: "Your name" }).fill("Ravi");
    await fp.getByRole("button", { name: "Save my vote" }).click();
    await expect(fp.getByText("Thanks! Your vote is saved.")).toBeVisible();
    await expect(fp.getByText("1 👍 · 0 👎")).toBeVisible();
    check();
  } finally {
    await friend.close();
  }

  // the creator sees the friend's vote
  await open(page, voteHref!);
  await expect(page.getByText("1 👍 · 0 👎")).toBeVisible();
  await expect(page.getByText(/Who voted \(1\//)).toBeVisible();
});
