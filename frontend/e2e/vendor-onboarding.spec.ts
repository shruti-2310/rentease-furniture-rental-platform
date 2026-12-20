import { expect, test, type Browser, type Page } from "@playwright/test";
import { ACCOUNTS, addPhoto, apiGet, choose, expectToast, signedIn, unique } from "./helpers";

/**
 * Workflow 2: a business applies, an admin approves it, the vendor lists a product with
 * plans and stock, the admin approves the product and it appears in the marketplace.
 */
test.describe.configure({ mode: "serial" });

const id = unique();
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const letters = (n: number) => Array.from({ length: n }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
const pan = `${letters(5)}${String(Math.floor(1000 + Math.random() * 9000))}${letters(1)}`;
const business = {
  owner: `E2E Owner ${id}`,
  email: `e2e.vendor.${id}@example.com`,
  phone: `8${String(Date.now()).slice(-9)}`,
  password: "E2eVendor@1234",
  name: `E2E Rentals ${id}`,
  gstin: `24${pan}1Z5`,
  pan,
};
const productName = `E2E Folding Desk ${id}`;

let browser: Browser;
let vendor: Page;
let admin: Page;
let productId = "";

test.beforeAll(async ({ browser: b }) => {
  browser = b;
  admin = await signedIn(browser, ACCOUNTS.admin);
});

test.afterAll(async () => {
  await Promise.all([vendor?.context().close(), admin?.context().close()]);
});

test("a business applies to become a vendor", async () => {
  vendor = await (await browser.newContext()).newPage();
  await vendor.goto("/become-a-vendor");
  await vendor.locator("#name").fill(business.owner);
  await vendor.locator("#email").fill(business.email);
  await vendor.locator("#phone").fill(business.phone);
  await vendor.locator("#password").fill(business.password);
  await vendor.locator("#confirmPassword").fill(business.password);
  await vendor.locator("#businessName").fill(business.name);
  await vendor.locator("#legalName").fill(`${business.name} Pvt Ltd`);
  await vendor.locator("#gstin").fill(business.gstin);
  await vendor.locator("#pan").fill(business.pan);
  await vendor.getByRole("radiogroup").getByText("Furniture", { exact: true }).click();
  await vendor.getByText("Furniture assembly").click();
  await vendor.getByText("Relocation help").click();
  await vendor.locator("#description").fill("Office and study furniture on rent for students and remote workers.");
  await vendor.locator("#line1").fill("5, E2E Industrial Estate");
  await choose(vendor, vendor.locator("#city"), "Ahmedabad");
  await vendor.locator("#postalCode").fill("380015");
  await vendor.getByRole("group", { name: "Cities you deliver to" }).getByText("Ahmedabad").click();
  await vendor.getByText(/agree to the RentEase vendor terms/).click();
  await Promise.all([vendor.waitForURL((u) => u.pathname.startsWith("/vendor")), vendor.getByRole("button", { name: "Submit application" }).click()]);
  await expectToast(vendor, "Application submitted");

  const profile = await apiGet<{ status: string; businessType: string; servicesOffered: string[] }>(vendor, "/vendor/profile");
  expect(profile).toMatchObject({ status: "pending", businessType: "furniture", servicesOffered: ["assembly", "relocation"] });
});

test("the admin reviews and approves the application", async () => {
  await admin.goto("/admin/vendor-approvals");
  const row = admin.getByRole("row", { name: new RegExp(business.name) });
  await row.getByRole("button", { name: "Approve" }).click();
  await admin.getByRole("alertdialog").getByRole("button").last().click();
  await expectToast(admin, "Vendor approved");
  await expect(row).toBeHidden();
});

test("the approved vendor lists a product with plans and stock, then submits it", async () => {
  await vendor.goto("/vendor/products/new");
  await vendor.locator("#p-name").fill(productName);
  await choose(vendor, vendor.locator("#p-cat"), "Study Tables");
  await vendor.locator("#p-brand").fill("E2E Works");
  await vendor.locator("#p-desc").fill("A sturdy folding desk with a scratch-resistant top, ideal for small rooms.");
  await addPhoto(vendor);
  await vendor.locator("#p-dep").fill("800");
  await vendor.locator("#p-del").fill("149");
  await Promise.all([vendor.waitForURL(/\/vendor\/products\/[a-f0-9]{24}$/), vendor.getByRole("button", { name: "Save draft" }).click()]);
  productId = vendor.url().split("/").pop()!;

  await vendor.getByRole("tab", { name: /Plans/ }).click();
  for (const [months, rent] of [[3, "449"], [6, "399"]] as const) {
    const offer = vendor.getByRole("checkbox", { name: `Offer ${months} months` });
    if ((await offer.getAttribute("data-state")) !== "checked") await offer.click();
    await vendor.getByLabel(`Monthly rent for ${months} months`).fill(rent);
  }
  await vendor.getByRole("button", { name: "Save plans" }).click();
  await expectToast(vendor, "Plans saved");

  // Register stock: two physical units.
  await vendor.goto(`/vendor/inventory?product=${productId}`);
  await vendor.getByRole("button", { name: "Add units" }).click();
  const dlg = vendor.getByRole("dialog");
  await dlg.locator("#fd-count").fill("2");
  await dlg.locator("#fd-prefix").fill("DESK");
  await dlg.getByRole("button", { name: "Add", exact: true }).click();
  await expectToast(vendor, "Units added");
  expect((await apiGet<{ total: number; available: number }>(vendor, `/vendor/inventory/summary?product=${productId}`)).total).toBe(2);

  await vendor.goto(`/vendor/products/${productId}`);
  await vendor.getByRole("button", { name: "Submit for review" }).click();
  await vendor.getByRole("alertdialog").getByRole("button").last().click();
  await expectToast(vendor, /review/i);
});

test("the admin approves the product and it is live in the marketplace", async () => {
  // Not visible to shoppers before approval.
  const guest = await (await browser.newContext()).newPage();
  const hidden = await guest.request.get(`/api/v1/products?q=${encodeURIComponent(productName)}`);
  expect((await hidden.json()).data.items.map((p: { name: string }) => p.name)).not.toContain(productName);

  await admin.goto(`/admin/products?search=${encodeURIComponent(productName)}`);
  await admin.getByRole("row", { name: new RegExp(productName) }).getByRole("button", { name: "Approve" }).click();
  await expectToast(admin, "Product approved and live");

  await guest.goto(`/products?q=${encodeURIComponent(productName)}`);
  await guest.getByRole("link", { name: new RegExp(productName) }).first().click();
  await expect(guest.getByRole("heading", { level: 1, name: productName })).toBeVisible();
  await expect(guest.getByRole("button", { name: /^3 months/ })).toBeVisible();

  // The partner page shows the business data: type, services, cities, products and prices.
  await guest.getByRole("link", { name: `by ${business.name}` }).click();
  await expect(guest.getByRole("heading", { level: 1, name: business.name })).toBeVisible();
  // Scoped to the partner summary: "Furniture" also appears in the menu and on the hidden previous route.
  await expect(guest.locator("p:visible", { hasText: "Verified partner" }).getByText("Furniture", { exact: true })).toBeVisible();
  for (const s of ["Delivery & pickup", "Furniture assembly", "Relocation help"]) await expect(guest.getByRole("listitem").filter({ hasText: s })).toBeVisible();
  await expect(guest.getByText("from ₹399")).toBeVisible(); // cheapest plan (6 months)
  await expect(guest.getByRole("link", { name: new RegExp(productName) }).first()).toBeVisible();
  await guest.context().close();
});
