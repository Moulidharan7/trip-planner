/** Optional accounts: passkey sign-up with a CDP virtual authenticator → /account → sign out. */
import { expect, open, test } from "./fixtures";

test("passkey sign-up, account page, sign out", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "virtual authenticator needs Chromium (CDP)");
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await open(page, "/signin");
  await expect(page.getByRole("button", { name: /Continue with a passkey/ })).toBeVisible();
  await page.getByRole("button", { name: /New\? Create a passkey/ }).click();
  await page.getByRole("textbox", { name: "Your name (optional)" }).fill("E2E Tester");
  await page.getByRole("button", { name: "Create a passkey", exact: true }).click();

  // signed in → back to the home page
  await page.waitForURL((u) => !u.pathname.startsWith("/signin"));
  await open(page, "/account");
  await expect(page.getByText("E2E Tester").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign-in methods" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await open(page, "/account");
  await expect(page.getByRole("heading", { name: "You're not signed in" })).toBeVisible();
});
