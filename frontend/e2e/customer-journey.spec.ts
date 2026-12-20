import { expect, test, type Browser, type Page } from "@playwright/test";
import { ACCOUNTS, addPhoto, apiGet, choose, expectToast, hook, signedIn, unique } from "./helpers";

/**
 * One rental of Shanti's "Compact Single Bed" followed from checkout to deposit refund.
 * Covers workflows 1 (customer rental), 7 (inventory), 3 (extension), 5 (maintenance)
 * and 4 (return). The tests share state, so they run in order.
 *
 * Time travel: staff can only complete a delivery or pickup on its scheduled day, and
 * early returns have a minimum term. The API's test-only hooks (E2E_TEST_HOOKS=true)
 * move those dates to today instead of waiting.
 */
test.describe.configure({ mode: "serial" });

const PRODUCT_SLUG = "compact-single-bed";
const id = unique();
const customer = { name: `E2E Buyer ${id}`, email: `e2e.${id}@example.com`, phone: `9${String(Date.now()).slice(-9)}`, password: "E2eTest@1234" };

type Summary = { total: number; available: number; reserved: number; rented: number; inspection: number; maintenance: number };
type RentalRow = { _id: string; rentalNumber: string; status: string; endDate: string; order: string; depositStatus?: string };

let browser: Browser;
let shopper: Page;
let vendor: Page;
let staff: Page;
let productId = "";
let orderNumber = "";
let rental: RentalRow;
let before: Summary;

const summary = () => apiGet<Summary>(vendor, `/vendor/inventory/summary?product=${productId}`);
const myRental = async () => (await apiGet<RentalRow[]>(shopper, "/rentals")).find((r) => r._id === rental._id)!;

/** Clicks an action; if it asks for confirmation, confirms it. */
async function act(page: Page, button: ReturnType<Page["locator"]>) {
  await button.click();
  const dialog = page.getByRole("alertdialog");
  if (await dialog.isVisible({ timeout: 1500 }).catch(() => false)) await dialog.getByRole("button").last().click();
}

test.beforeAll(async ({ browser: b }) => {
  browser = b;
  vendor = await signedIn(browser, ACCOUNTS.shanti);
  staff = await signedIn(browser, ACCOUNTS.ravi);
  const p = await apiGet<{ _id: string }>(vendor, `/products/${PRODUCT_SLUG}`);
  productId = p._id;
  before = await summary();
});

test.afterAll(async () => {
  await Promise.all([shopper?.context().close(), vendor?.context().close(), staff?.context().close()]);
});

test("W1 · a new customer registers, rents a bed and pays", async () => {
  const context = await browser.newContext();
  shopper = await context.newPage();

  await shopper.goto("/register");
  await shopper.locator("#name").fill(customer.name);
  await shopper.locator("#email").fill(customer.email);
  await shopper.locator("#phone").fill(customer.phone);
  await shopper.locator("#password").fill(customer.password);
  await shopper.locator("#confirmPassword").fill(customer.password);
  await shopper.getByText(/I agree to the RentEase rental terms/).click();
  await Promise.all([shopper.waitForURL((u) => u.pathname === "/customer"), shopper.getByRole("button", { name: "Create account" }).click()]);

  // Browse → product → tenure → availability → cart
  await shopper.goto("/products?q=compact+single");
  await shopper.getByRole("link", { name: /Compact Single Bed/ }).first().click();
  await expect(shopper.getByRole("heading", { level: 1, name: "Compact Single Bed" })).toBeVisible();
  await shopper.getByRole("button", { name: /^3 months/ }).click();
  await expect(shopper.getByRole("button", { name: /^3 months/ })).toHaveAttribute("aria-pressed", "true");
  await shopper.getByRole("tab", { name: "Availability" }).click();
  await expect(shopper.getByRole("grid", { name: "Availability for the next six weeks" })).toBeVisible();
  await shopper.getByRole("button", { name: "Add to cart" }).click();
  await expectToast(shopper, /cart/i);

  await shopper.goto("/cart");
  await expect(shopper.getByLabel("Cart items")).toContainText("Compact Single Bed");
  await shopper.getByRole("link", { name: "Proceed to checkout" }).click();

  // Address
  await shopper.getByRole("button", { name: "Add address" }).click();
  const dlg = shopper.getByRole("dialog");
  await dlg.locator("#fd-fullName").fill(customer.name);
  await dlg.locator("#fd-phone").fill(customer.phone);
  await dlg.locator("#fd-line1").fill("12, Test Residency");
  await dlg.locator("#fd-postalCode").fill("380054");
  await choose(shopper, dlg.locator("#fd-city"), "Ahmedabad");
  await dlg.getByRole("button", { name: "Save address" }).click();
  await expectToast(shopper, "Address saved");
  await expect(shopper.getByRole("radio", { name: new RegExp(customer.name) })).toHaveAttribute("aria-checked", "true");
  await shopper.getByRole("button", { name: "Continue" }).click();

  // Slot
  await shopper.getByRole("radiogroup", { name: "Time slot" }).getByRole("radio").and(shopper.locator(":enabled")).first().click();
  await shopper.getByRole("button", { name: "Continue" }).click();

  // Review → place → pay
  await expect(shopper.getByText("Review your order")).toBeVisible();
  await shopper.getByText(/I agree to the rental terms/).click();
  await shopper.getByRole("button", { name: "Place order and pay" }).click();
  const payHeading = shopper.getByRole("heading", { name: /Pay for order RE-/ });
  await expect(payHeading).toBeVisible();
  orderNumber = (await payHeading.textContent())!.match(/RE-[\d-]+/)![0];
  await shopper.getByRole("button", { name: "Pay now" }).click();
  await shopper.getByRole("button", { name: "Simulate successful payment" }).click();
  await expect(shopper.getByText("Order placed!")).toBeVisible();

  const rentals = await apiGet<RentalRow[]>(shopper, "/rentals");
  expect(rentals).toHaveLength(1);
  rental = rentals[0];
});

test("W7 · the booking reserves a unit", async () => {
  const now = await summary();
  expect(now.available).toBe(before.available - 1);
  expect(now.reserved).toBe(before.reserved + 1);
});

test("W1 · vendor confirms and assigns; staff delivers; the rental goes active", async () => {
  await vendor.goto("/vendor/bookings");
  const row = vendor.getByRole("row", { name: new RegExp(customer.name) });
  await act(vendor, row.getByRole("button", { name: "Confirm" }));
  await expectToast(vendor, "Booking confirmed");

  await vendor.goto("/vendor/deliveries?status=unassigned");
  await vendor.getByRole("row", { name: new RegExp(customer.name) }).getByRole("button", { name: "Assign" }).click();
  await choose(vendor, vendor.getByRole("dialog").getByRole("combobox").first(), /Ravi Kumar/);
  await vendor.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expectToast(vendor, "Delivery assigned");

  await hook(vendor, `/orders/${orderNumber}/due-today`);

  await staff.goto("/delivery/tasks?scope=today");
  const card = staff.getByRole("listitem").filter({ has: staff.locator(`a[href="tel:${customer.phone}"]`) }).first();
  await card.getByRole("link", { name: "Open task" }).click();
  await staff.getByRole("button", { name: "Accept task" }).click();
  await staff.getByRole("button", { name: /Start: I.m on the way/ }).click();
  await staff.getByRole("button", { name: /I.ve arrived/ }).click();
  await addPhoto(staff);
  await staff.locator("#recv").fill(customer.name);
  await staff.getByRole("button", { name: "Confirm delivery" }).click();
  await expectToast(staff, "Delivered");

  await expect.poll(async () => (await myRental()).status).toBe("active");
  await shopper.goto(`/customer/rentals/${rental._id}`);
  await expect(shopper.getByRole("button", { name: "Extend rental" })).toBeVisible();
});

test("W7 · a delivered unit counts as rented", async () => {
  const now = await summary();
  expect(now.rented).toBe(before.rented + 1);
  expect(now.reserved).toBe(before.reserved);
});

test("W3 · the customer extends by 3 months and the vendor approves", async () => {
  const oldEnd = (await myRental()).endDate;
  await shopper.getByRole("button", { name: "Extend rental" }).click();
  const dlg = shopper.getByRole("dialog");
  await expect(dlg.getByText("New end date")).toBeVisible();
  await dlg.getByRole("button", { name: "Request extension" }).click();
  await expectToast(shopper, "Extension requested");

  await vendor.goto("/vendor/extensions");
  await act(vendor, vendor.getByRole("row", { name: new RegExp(rental.rentalNumber) }).getByRole("button", { name: "Approve" }));
  await expectToast(vendor, "Extension approved");

  await expect.poll(async () => (await myRental()).endDate).not.toBe(oldEnd);
  const end = new Date((await myRental()).endDate);
  const expected = new Date(oldEnd);
  expected.setMonth(expected.getMonth() + 3);
  expect(Math.abs(end.getTime() - expected.getTime())).toBeLessThan(3 * 86_400_000);
  await shopper.reload();
  await expect(shopper.getByText(/\+3 month\(s\)/)).toBeVisible();
});

test("W5 · a maintenance ticket is assigned, worked on and resolved", async () => {
  await shopper.goto(`/customer/maintenance?new=${rental._id}`);
  const dlg = shopper.getByRole("dialog");
  await expect(dlg).toBeVisible();
  await dlg.locator("#t-desc").fill("The bed creaks loudly when anyone sits on it.");
  await dlg.getByRole("button", { name: "Send request" }).click();
  await expect(dlg).toBeHidden();
  const [ticket] = await apiGet<Array<{ ticketNumber: string }>>(shopper, "/maintenance");
  expect(ticket?.ticketNumber).toBeTruthy();

  await vendor.goto("/vendor/maintenance");
  await vendor.getByRole("row", { name: new RegExp(ticket.ticketNumber) }).first().click();
  const sheet = vendor.getByRole("dialog");
  await choose(vendor, sheet.getByRole("combobox").filter({ hasText: "Choose next step" }), "Assigned");
  await choose(vendor, sheet.getByRole("combobox").filter({ hasText: "Choose technician" }), /Ravi Kumar/);
  await sheet.getByRole("button", { name: "Update ticket" }).click();
  await expect(sheet.getByText("Ravi Kumar").first()).toBeVisible();

  await staff.goto("/delivery/maintenance");
  await staff.getByRole("row", { name: new RegExp(ticket.ticketNumber) }).first().click();
  const panel = staff.getByRole("dialog");
  await choose(staff, panel.getByRole("combobox").filter({ hasText: "Choose next step" }), "In progress");
  await panel.getByRole("button", { name: "Update ticket" }).click();
  await choose(staff, panel.getByRole("combobox").filter({ hasText: "Choose next step" }), "Resolved");
  await panel.getByPlaceholder("What was done (shown to the customer)").fill("Tightened the frame bolts and added felt pads.");
  await panel.getByRole("button", { name: "Update ticket" }).click();

  await shopper.reload();
  await expect(shopper.getByText("Resolved").first()).toBeVisible();
  // The customer is notified with the resolution text.
  const { items } = await apiGet<{ items: Array<{ title: string; body: string }> }>(shopper, "/notifications");
  expect(items.some((n) => n.title.startsWith(ticket.ticketNumber) && n.body.includes("Tightened the frame bolts"))).toBeTruthy();
});

test("W4 · the customer returns the bed; pickup, inspection and deposit refund", async () => {
  // Jump to five days before the (extended) end date so this is an end-of-term return.
  await hook(vendor, `/rentals/${rental.rentalNumber}/age`, { endsInDays: 5 });

  await shopper.goto(`/customer/rentals/${rental._id}`);
  await shopper.getByRole("button", { name: "Schedule return" }).click();
  const dlg = shopper.getByRole("dialog");
  await expect(dlg.getByText("End-of-term return")).toBeVisible();
  await dlg.getByRole("button", { name: "Request return" }).click();
  await expectToast(shopper, "Return requested");

  await vendor.goto("/vendor/returns");
  await act(vendor, vendor.getByRole("row", { name: new RegExp(rental.rentalNumber) }).getByRole("button", { name: "Confirm" }));
  await expectToast(vendor, "Return confirmed");
  await vendor.getByRole("row", { name: new RegExp(rental.rentalNumber) }).getByRole("button", { name: "Schedule" }).click();
  const sp = vendor.getByRole("dialog");
  await choose(vendor, sp.getByRole("combobox").first(), /Ravi Kumar/);
  await sp.getByRole("button", { name: "Save" }).click();
  await expectToast(vendor, "Pickup scheduled");

  await hook(vendor, `/orders/${orderNumber}/due-today`);

  await staff.goto("/delivery/tasks?scope=today");
  const card = staff.getByRole("listitem").filter({ has: staff.locator(`a[href="tel:${customer.phone}"]`) }).first();
  await card.getByRole("link", { name: "Open task" }).click();
  await expect(staff.getByRole("heading", { name: /Pickup: Compact Single Bed/ })).toBeVisible();
  await addPhoto(staff);
  await staff.getByRole("button", { name: /Item collected/ }).click();
  await expectToast(staff, "Collected");

  await expect.poll(async () => (await summary()).inspection).toBe(before.inspection + 1);

  await staff.getByRole("button", { name: "Record inspection" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Save inspection" }).click();

  await expect.poll(async () => (await myRental()).status).toBe("completed");
  const detail = await apiGet<{ depositStatus: string; refunds: Array<{ kind: string; amountPaise: number }> }>(shopper, `/rentals/${rental._id}`);
  expect(detail.depositStatus).toBe("refunded");
  expect(detail.refunds.find((r) => r.kind === "deposit")?.amountPaise).toBe(150000);
});

test("W7 · after inspection the unit is available again", async () => {
  const now = await summary();
  expect(now.available).toBe(before.available);
  expect(now.rented).toBe(before.rented);
  expect(now.inspection).toBe(before.inspection);
});
