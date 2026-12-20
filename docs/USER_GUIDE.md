# RentEase: User Guide

RentEase has four kinds of account. Each one opens its own panel after sign-in:

| Role | Panel | What it is for |
|---|---|---|
| Customer | `/customer` | Renting, bills, returns, repairs |
| Vendor | `/vendor` | Products, stock, bookings, deliveries, revenue |
| Delivery staff | `/delivery` | Today's deliveries, pickups, inspections, repair visits |
| Super admin | `/admin` | Approvals, monitoring, disputes, reports, settings |

**Trying it out.** A development build comes with demo accounts for every role. They are listed in the [README](../README.md#demo-data-and-accounts-development-only). Payments in development go through a **simulated gateway**: every payment screen says so, and no money moves.

**Your account.**
- After you sign up, we email you a link to confirm your address. Until you open it, your panel shows a reminder with a **Resend link** button. Only the newest link works, and each link expires after 24 hours. You can use RentEase while you wait.
- **Forgot your password?** Use the link under the password field on the sign-in page. We email you a reset link that works once and expires in 30 minutes. After you set a new password, every other device is signed out.

**Theme.** Use the sun/moon button in the header to pick Light, Dark or System. The choice is saved in your browser.

---

## Customers

### Find something to rent
1. **Choose your city** in the header. Products, stock and delivery slots all depend on it.
2. **Browse** from the home page, the Furniture, Appliances or Essentials menus, or the search box. On the product list you can filter by category, price, plan length, condition, brand and "in stock", and sort the results.
3. **Open a product** to see:
   - its photos and rental plans. Longer plans cost less per month.
   - "Pay today", which adds the first month, delivery, GST and the refundable deposit.
   - an availability calendar for the next six weeks.
   - the policies for extension and early return, and reviews.
   - who rents it out. Click **by <vendor>** to open the partner's page: what they rent, the services they offer (assembly, installation and so on), the cities they deliver to, their rating and all their products.
4. **Packages** (`/packages`) bundle a room or a whole move-in at a lower total price. "Add whole package to cart" adds every item at once.

### Cart and checkout
1. **In the cart**, you can:
   - change each item's plan length or quantity
   - apply a coupon
   - see the full price breakdown.
2. **Proceed to checkout**, then:
   - **Address:** pick a saved address or add a new one.
   - **Delivery:** choose a date and a time slot. Only slots with space left can be picked.
   - **Review:** check the order and accept the rental terms. Then press **Place order and pay**.
   - **Payment:** the items stay reserved for you while you pay. If a payment fails, press **Try again**. You can also pay later from the order page while the reservation lasts.
3. The confirmation page links to the order, where you can **track the delivery**.

### After delivery
Your rental becomes **active** once the delivery person hands the item over. Open **Rentals** to see it. From there you can:

- **Pay monthly bills** under Payments. Rent is billed in advance.
- **Extend the rental.** Choose the extra months and check the new end date and price. The vendor confirms it, and the new end date appears on the rental.
- **Report a problem.** This opens a repair request. Describe the issue (at least 10 characters), add photos and suggest a visit date if you like. Under Maintenance you can follow the ticket and reply to the vendor.
- **Schedule a return.** Pick the pickup date. The dialog tells you if it counts as an early return and shows the fee. The vendor confirms the return and schedules a pickup.
- **Get your deposit back.** After pickup the item is inspected. With no damage, the deposit is refunded in full (minus any early-return fee).
- **Handle a damage charge.** If damage was found, you see the amount the admin approved. You can **Accept charge** or **Dispute** it. While a dispute is open nothing is deducted, and an admin makes the final decision.

You can also keep a **Wishlist**, manage **Addresses**, write **Reviews** for items you have rented, and read **Notifications**.

---

## Vendors

### Get approved
1. Apply at **Become a vendor** (`/become-a-vendor`). You need:
   - your business details, GSTIN and PAN
   - a business address
   - the cities you deliver to
   - what you rent out (furniture, appliances or both) and the services you offer: installation, assembly, repair, relocation help, cleaning.
2. An admin reviews the application. Until you are approved you can sign in and prepare products, but you cannot submit them for review.

You can change what you rent out and your services later under **Profile → What you offer**. Once approved, **View your public page** opens the page customers see.

### List products
1. Go to **Products → New product**. Enter the name, category, description, photos, deposit and delivery charge. Then **Save draft**.
2. On the product page:
   - Open the **Plans** tab, tick the plan lengths you offer, set a monthly rent for each, and press **Save plans**.
   - Set the extension and early-return rules.
3. Register **stock** under **Inventory → Add units**. Every physical unit gets its own serial number, so the same item is never booked twice.
4. Press **Submit for review**. Once an admin approves the product, it is live in the marketplace for your cities.

### Run bookings
1. Open **Bookings** for new paid orders.
   - **Confirm** a booking, or **Decline** it with a reason. The customer is refunded if you decline.
2. Under **Deliveries** (filter: Unassigned), **Assign** a staff member. You can reschedule until the driver is on the way.
3. Under **Extensions**, approve or decline extension requests.
4. Under **Returns**, handle return requests:
   - **Confirm** the request, then **Schedule** the pickup with a staff member and a date.
   - After collection, you or your staff record the **inspection**. If you report damage, it goes to the admin for review.
5. Under **Maintenance**, assign each repair ticket to a technician and follow its progress.

### Inventory states
Each unit moves through these states:

- **available:** free to book.
- **reserved:** booked, not yet delivered.
- **rented:** with the customer.
- **inspection:** collected, waiting to be checked.
- **available again:** only after it passes inspection. If it fails, the unit is marked damaged or sent to maintenance.

You can also mark units for maintenance or block dates manually.

### Money
- **Revenue** shows what you earned, the platform commission, and settlements.
- **Reports** export bookings, revenue and stock as CSV.
- You can run your own **Coupons**.
- The **Overview** shows your repeat customers (the share who placed another order or extended a rental) and your average repair time over the last 90 days.

---

## Delivery staff

1. **Today** lists the deliveries and pickups assigned to you for today. **All tasks** also shows the next 14 days and your history.
2. **A delivery:**
   1. Open the task.
   2. Press **Accept task**, then **Start: I'm on the way**, then **I've arrived**.
   3. Take a handover photo, enter who received the item, and press **Confirm delivery**. The customer's rental becomes active at this point.
   4. If you cannot deliver, record the reason. The vendor will reschedule.
3. **A pickup:**
   1. Take a photo at collection and press **Item collected**.
   2. Press **Record inspection**, go through the checklist, choose the condition, and add notes, photos and an estimate if there is damage.
4. **Maintenance visits** lists the repair tickets assigned to you. Move each one to **In progress**, then **Resolved** with a note on what was done. The customer is notified.

You can only complete a delivery or pickup on its scheduled day.

---

## Super admin

| Area | What you can do |
|---|---|
| **Overview** | Live KPIs: MRR, revenue, active rentals, orders, pending approvals and payments, fleet use, customer retention (customers who ordered again or extended) and average maintenance resolution time over the last 90 days. Also alerts and charts. |
| **Vendor approvals / Vendors** | Approve or reject applications; suspend or reactivate vendors. A vendor's page shows what they rent out and the services they offer. |
| **Products** | Approve or reject submitted products, suspend live ones and reinstate them |
| **Categories, Packages, Service areas** | Manage the catalogue structure, bundles, cities and areas |
| **Orders, Rentals, Deliveries, Pickups** | Monitor every order and rental and open any of them in detail |
| **Damage claims** | Review a vendor's damage report and decide the amount the customer is charged |
| **Disputes** | Read both sides and resolve. Your decision sets the final deduction, and the rest of the deposit is refunded. |
| **Payments, Refunds, Commissions, Settlements** | Follow the money, including simulated payments |
| **Customers, Staff** | View and suspend accounts |
| **Reports** | Revenue, rentals, orders, payments, customers, vendors, inventory, maintenance, returns, damage claims and cities, for any date range, with CSV download |
| **Coupons, Content, Announcements** | Run promotions; edit FAQs, testimonials and site banners |
| **Settings, Audit logs** | Platform settings (commission, GST, holds). The audit log records every sensitive action. |
