import { expect, type Browser, type Page } from "@playwright/test";

/** Demo accounts created by the API's dev seed (in-memory mode only). */
export const ACCOUNTS = {
  admin: { email: "admin@rentease.dev", password: "DevAdmin@123" },
  shanti: { email: "shanti@vendor.rentease.dev", password: "Vendor@1234" },
  ravi: { email: "ravi@staff.rentease.dev", password: "Staff@1234" },
} as const;

/** A 1×1 PNG, enough for every photo field (the API checks the real file type). */
const PNG = Buffer.from(
  "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA6364F8CF000000040001FD4B0E1A0000000049454E44AE426082",
  "hex",
);

export const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A signed-in page in its own browser context, so each role keeps its own cookies. */
export async function signedIn(browser: Browser, account: { email: string; password: string }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(account.password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.getByRole("button", { name: "Sign in" }).click()]);
  return page;
}

/** Waits for a toast with this text (success messages only appear after the API confirms). */
export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

/** Uploads one photo through the first (or given) image picker and waits for its thumbnail. */
export async function addPhoto(page: Page, scope = page.locator("body")) {
  const before = await scope.locator("img").count();
  await scope.locator('input[type="file"]').first().setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(() => scope.locator("img").count()).toBeGreaterThan(before);
}

/** Picks an option in a Radix select identified by its trigger. */
export async function choose(page: Page, trigger: ReturnType<Page["locator"]>, option: string | RegExp) {
  await trigger.click();
  await page.getByRole("option", { name: option }).first().click();
}

/** Test-only time travel (API started with E2E_TEST_HOOKS=true). */
export async function hook(page: Page, path: string, body: unknown = {}) {
  const res = await page.request.post(`/api/v1/__e2e__${path}`, { data: body });
  expect(res.ok(), `E2E hook ${path} failed (${res.status()}). Start the API with E2E_TEST_HOOKS=true.`).toBeTruthy();
  return (await res.json()).data;
}

/** Reads JSON from the API as the page's signed-in user (for assertions only). */
export async function apiGet<T>(page: Page, path: string): Promise<T> {
  const res = await page.request.get(`/api/v1${path}`);
  expect(res.ok(), `GET ${path} → ${res.status()}`).toBeTruthy();
  return (await res.json()).data as T;
}

/**
 * Path and query of the link in the newest email to `to` that contains `pathPart`
 * (the dev mailer only logs mail; with E2E_TEST_HOOKS=true the API keeps recent messages).
 */
export async function emailLink(page: Page, to: string, pathPart: string): Promise<string> {
  let link = "";
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/v1/__e2e__/mail?to=${encodeURIComponent(to)}`);
      if (!res.ok()) return "";
      const text: string = (await res.json()).data.text;
      const m = text.match(/https?:\/\/[^\s]+/);
      link = m && m[0].includes(pathPart) ? m[0] : "";
      return link;
    }, { message: `email with a ${pathPart} link to ${to}` })
    .not.toBe("");
  const u = new URL(link);
  return `${u.pathname}${u.search}`;
}
