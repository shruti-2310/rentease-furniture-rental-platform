import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { ACCOUNTS, apiGet, expectToast, signedIn } from "./helpers";

/**
 * Workflow 6: platform overview, vendor and product moderation, order monitoring,
 * a damage dispute from review to resolution, revenue and a CSV report.
 *
 * The dispute test uses the demo seed's damaged-table claim for Sneha Kapoor, so it
 * needs a freshly seeded API (it skips itself if that claim was already decided).
 */
test.describe.configure({ mode: "serial" });

const SNEHA = { email: "sneha@customer.rentease.dev", password: "Demo@1234" };
const PRODUCT = "Study Table with Bookshelf";

let admin: Page;

test.beforeAll(async ({ browser }) => {
  admin = await signedIn(browser, ACCOUNTS.admin);
});

test.afterAll(async () => {
  await admin?.context().close();
});

test("overview shows live KPIs, alerts and charts", async () => {
  await admin.goto("/admin");
  await expect(admin.getByRole("heading", { name: "Platform overview" })).toBeVisible();
  for (const label of ["Monthly recurring revenue", "Active rentals", "Total orders", "Customers", "Vendor approvals", "Fleet utilisation"]) {
    await expect(admin.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(admin.getByText("Revenue", { exact: true }).first()).toBeVisible();
  const d = await apiGet<{ kpis: { totalOrders: number; activeRentals: number } }>(admin, "/admin/dashboard");
  expect(d.kpis.totalOrders).toBeGreaterThan(0);
  expect(d.kpis.activeRentals).toBeGreaterThan(0);
});

test("the vendor approval queue lists the pending applicant", async () => {
  await admin.goto("/admin/vendor-approvals");
  const row = admin.getByRole("row", { name: /Sabarmati Decor Co\./ });
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
});

test("a product can be suspended from the marketplace and reinstated", async () => {
  const visible = async () => {
    const res = await admin.request.get(`/api/v1/products?q=${encodeURIComponent(PRODUCT)}`);
    return ((await res.json()).data.items as Array<{ name: string }>).some((p) => p.name === PRODUCT);
  };
  expect(await visible()).toBe(true);

  await admin.goto(`/admin/products?search=${encodeURIComponent(PRODUCT)}`);
  const row = admin.getByRole("row", { name: new RegExp(PRODUCT) });
  await row.getByRole("button", { name: "Suspend" }).click();
  const dlg = admin.getByRole("alertdialog");
  await dlg.locator("#action-reason").fill("E2E check: temporarily hidden");
  await dlg.getByRole("button").last().click();
  await expect(row.getByRole("button", { name: "Reinstate" })).toBeVisible();
  expect(await visible()).toBe(false);

  await row.getByRole("button", { name: "Reinstate" }).click();
  await expectToast(admin, "Product reinstated");
  expect(await visible()).toBe(true);
});

test("orders can be monitored down to a single order", async () => {
  await admin.goto("/admin/orders");
  const first = admin.getByRole("row").filter({ hasText: /RE-\d{4}-\d{6}/ }).first();
  const orderNumber = (await first.textContent())!.match(/RE-\d{4}-\d{6}/)![0];
  await first.click();
  await expect(admin).toHaveURL(/\/admin\/orders\/[a-f0-9]{24}$/);
  await expect(admin.getByRole("heading", { name: new RegExp(`Order ${orderNumber}`) })).toBeVisible();
});

test("a damage claim is reviewed, disputed by the customer and resolved", async ({ browser }) => {
  await admin.goto("/admin/damage-claims");
  await expect(admin.getByRole("row").nth(1)).toBeVisible();
  const row = admin.getByRole("row", { name: /Sneha Kapoor/ }).filter({ has: admin.getByRole("button", { name: "Decide" }) });
  test.skip((await row.count()) === 0, "The seeded damage claim was already decided. Restart the API for a fresh seed.");

  // 1. Admin reviews the vendor's ₹1,200 claim and approves ₹800.
  await row.getByRole("button", { name: "Decide" }).click();
  let dlg = admin.getByRole("dialog");
  await dlg.locator("#fd-approvedPaise").fill("800");
  await dlg.locator("#fd-note").fill("Scratch confirmed from photos; the leg crack looks pre-existing.");
  await dlg.getByRole("button", { name: "Record decision" }).click();
  await expectToast(admin, "Decision recorded");

  // 2. The customer disputes the charge from the rental page.
  const sneha = await signedIn(browser, SNEHA);
  const rentals = await apiGet<Array<{ _id: string }>>(sneha, "/rentals");
  let rentalId = "";
  for (const r of rentals) {
    const detail = await apiGet<{ damageClaims: Array<{ status: string }> }>(sneha, `/rentals/${r._id}`);
    if (detail.damageClaims.some((c) => c.status === "partially_approved")) rentalId = r._id;
  }
  expect(rentalId, "rental with the reviewed claim").toBeTruthy();
  await sneha.goto(`/customer/rentals/${rentalId}`);
  await sneha.getByRole("button", { name: "Dispute" }).click();
  const subject = `Leg was cracked at delivery ${Date.now()}`;
  await sneha.locator("#d-sub").fill(subject);
  await sneha.locator("#d-desc").fill("The cracked leg is visible in my delivery photo; only the scratch is mine.");
  await sneha.getByRole("button", { name: "Raise dispute" }).click();
  await expectToast(sneha, "Dispute raised");

  // 3. Admin resolves it: the customer pays ₹500, the rest of the deposit is refunded.
  await admin.goto("/admin/disputes");
  await admin.getByRole("row", { name: new RegExp(subject) }).click();
  await admin.getByRole("button", { name: "Resolve" }).click();
  dlg = admin.getByRole("dialog", { name: "Resolve dispute" });
  await dlg.locator("#fd-decidedPaise").fill("500");
  await dlg.locator("#fd-resolution").fill("Charging only for the scratch; the leg damage is waived.");
  await dlg.getByRole("button", { name: "Resolve and settle" }).click();
  await expectToast(admin, "Dispute resolved");

  const after = await apiGet<{ damageClaims: Array<{ status: string }>; disputes: Array<{ status: string }>; refunds: Array<{ kind: string }> }>(sneha, `/rentals/${rentalId}`);
  expect(after.disputes.at(-1)?.status).toBe("resolved");
  expect(after.damageClaims.at(-1)?.status).toBe("settled");
  expect(after.refunds.length).toBeGreaterThan(0);
  await sneha.context().close();
});

test("revenue and commissions are visible, and a report downloads as CSV", async () => {
  await admin.goto("/admin/commissions");
  await expect(admin.getByRole("heading", { name: "Commissions" })).toBeVisible();
  await expect(admin.getByRole("row").nth(1)).toBeVisible();

  await admin.goto("/admin/reports");
  await expect(admin.getByText(/ · \d+ row\(s\) · /)).toBeVisible();
  const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("button", { name: "Download CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv.split("\n")[0]).toMatch(/month/i);
  expect(csv.trim().split("\n").length).toBeGreaterThan(1);
});
