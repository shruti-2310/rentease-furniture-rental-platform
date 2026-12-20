import { expect, test } from "@playwright/test";
import { emailLink, expectToast, unique } from "./helpers";

/** Email verification (link, resend, single use) and the forgot/reset password flow. */
test.describe.configure({ mode: "serial" });

const id = unique();
const user = { name: `E2E Verify ${id}`, email: `e2e.verify.${id}@example.com`, password: "E2eFirst@1234", newPassword: "E2eSecond@5678" };

test("a new customer verifies their email from the link; only the newest link works", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/register");
  await page.locator("#name").fill(user.name);
  await page.locator("#email:visible").fill(user.email);
  await page.locator("#password:visible").fill(user.password);
  await page.locator("#confirmPassword:visible").fill(user.password);
  await page.getByText(/I agree to the RentEase rental terms/).click();
  await Promise.all([page.waitForURL((u) => u.pathname === "/customer"), page.getByRole("button", { name: "Create account" }).click()]);

  const banner = page.getByRole("region", { name: "Email verification" });
  await expect(banner).toContainText(user.email);
  const first = await emailLink(page, user.email, "/verify-email");

  await banner.getByRole("button", { name: "Resend link" }).click();
  await expectToast(page, `Verification link sent to ${user.email}`);
  let second = first;
  await expect.poll(async () => (second = await emailLink(page, user.email, "/verify-email"))).not.toBe(first);

  // The replaced link no longer works.
  await page.goto(first);
  await expect(page.getByText("We couldn't verify this link")).toBeVisible();

  await page.goto(second);
  await expect(page.getByText("Email verified")).toBeVisible();
  await page.getByRole("link", { name: "Go to your dashboard" }).click();
  await expect(page).toHaveURL(/\/customer$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Email verification" })).toHaveCount(0);
  await page.context().close();
});

test("a signed-out user resets a forgotten password", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.locator("#email:visible").fill(user.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  await page.goto(await emailLink(page, user.email, "/reset-password"));
  await page.locator("#password:visible").fill(user.newPassword);
  await page.locator("#confirmPassword:visible").fill("Mismatch@0000");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Passwords do not match")).toBeVisible();
  await page.locator("#confirmPassword:visible").fill(user.newPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Password updated")).toBeVisible();

  // The old password stops working; the new one signs in.
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.locator("#email:visible").fill(user.email);
  await page.locator("#password:visible").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /invalid|incorrect/i })).toBeVisible();
  await page.locator("#password:visible").fill(user.newPassword);
  await Promise.all([page.waitForURL((u) => u.pathname === "/customer"), page.getByRole("button", { name: "Sign in" }).click()]);
  await page.context().close();
});

test("an unknown email gets the same answer, and a used reset link is refused", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/forgot-password");
  await page.locator("#email:visible").fill(`nobody.${id}@example.com`);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  await page.goto(await emailLink(page, user.email, "/reset-password"));
  await page.locator("#password:visible").fill("E2eThird@9999");
  await page.locator("#confirmPassword:visible").fill("E2eThird@9999");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText(/invalid or has expired/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Request a new link" })).toBeVisible();
  await page.context().close();
});
