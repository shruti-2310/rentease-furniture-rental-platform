import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck, BarChart3, Bell, Boxes, Building2, CalendarClock, ClipboardCheck, ClipboardList, Coins, CreditCard, FileClock, FileText, Gavel,
  Hammer, Heart, Home, IndianRupee, LayoutDashboard, LifeBuoy, ListTree, MapPin, Megaphone, Package, PackageCheck, Percent, Receipt,
  RotateCcw, ScrollText, Settings, ShieldAlert, ShoppingBag, Star, Tags, TicketPercent, Truck, UserCog, Users, Wallet, Wrench,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}
export interface NavSection {
  title?: string;
  items: NavItem[];
}

export const ADMIN_NAV: NavSection[] = [
  { items: [{ label: "Overview", href: "/admin", icon: LayoutDashboard }] },
  {
    title: "People",
    items: [
      { label: "Customers", href: "/admin/customers", icon: Users },
      { label: "Vendors", href: "/admin/vendors", icon: Building2 },
      { label: "Vendor approvals", href: "/admin/vendor-approvals", icon: BadgeCheck },
      { label: "Delivery staff", href: "/admin/staff", icon: UserCog },
    ],
  },
  {
    title: "Catalog",
    items: [
      { label: "Products", href: "/admin/products", icon: Package },
      { label: "Categories", href: "/admin/categories", icon: ListTree },
      { label: "Inventory", href: "/admin/inventory", icon: Boxes },
      { label: "Packages", href: "/admin/packages", icon: PackageCheck },
    ],
  },
  {
    title: "Operations",
    items: [
      { label: "Orders", href: "/admin/orders", icon: ShoppingBag },
      { label: "Rentals", href: "/admin/rentals", icon: CalendarClock },
      { label: "Deliveries", href: "/admin/deliveries", icon: Truck },
      { label: "Pickups", href: "/admin/pickups", icon: RotateCcw },
      { label: "Maintenance", href: "/admin/maintenance", icon: Wrench },
      { label: "Damage claims", href: "/admin/damage-claims", icon: ShieldAlert },
      { label: "Disputes", href: "/admin/disputes", icon: Gavel },
    ],
  },
  {
    title: "Finance",
    items: [
      { label: "Payments", href: "/admin/payments", icon: CreditCard },
      { label: "Refunds", href: "/admin/refunds", icon: Receipt },
      { label: "Settlements", href: "/admin/settlements", icon: Wallet },
      { label: "Commissions", href: "/admin/commissions", icon: Percent },
    ],
  },
  {
    title: "Platform",
    items: [
      { label: "Service areas", href: "/admin/service-areas", icon: MapPin },
      { label: "Coupons & offers", href: "/admin/coupons", icon: TicketPercent },
      { label: "Reviews", href: "/admin/reviews", icon: Star },
      { label: "Notifications", href: "/admin/notifications", icon: Bell },
      { label: "Announcements", href: "/admin/announcements", icon: Megaphone },
      { label: "Reports", href: "/admin/reports", icon: BarChart3 },
      { label: "Website content", href: "/admin/content", icon: FileText },
      { label: "Audit logs", href: "/admin/audit-logs", icon: ScrollText },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

export const VENDOR_NAV: NavSection[] = [
  { items: [{ label: "Overview", href: "/vendor", icon: LayoutDashboard }, { label: "Business profile", href: "/vendor/profile", icon: Building2 }] },
  {
    title: "Catalog",
    items: [
      { label: "Products", href: "/vendor/products", icon: Package },
      { label: "Inventory", href: "/vendor/inventory", icon: Boxes },
      { label: "Coupons", href: "/vendor/coupons", icon: Tags },
    ],
  },
  {
    title: "Rentals",
    items: [
      { label: "Bookings", href: "/vendor/bookings", icon: ClipboardCheck },
      { label: "Active rentals", href: "/vendor/rentals", icon: CalendarClock },
      { label: "Deliveries", href: "/vendor/deliveries", icon: Truck },
      { label: "Returns & pickups", href: "/vendor/returns", icon: RotateCcw },
      { label: "Extensions", href: "/vendor/extensions", icon: FileClock },
      { label: "Maintenance", href: "/vendor/maintenance", icon: Wrench },
      { label: "Damage reports", href: "/vendor/damage-reports", icon: ShieldAlert },
    ],
  },
  {
    title: "Business",
    items: [
      { label: "Delivery team", href: "/vendor/staff", icon: UserCog },
      { label: "Revenue & payouts", href: "/vendor/revenue", icon: IndianRupee },
      { label: "Reviews", href: "/vendor/reviews", icon: Star },
      { label: "Reports", href: "/vendor/reports", icon: BarChart3 },
      { label: "Notifications", href: "/vendor/notifications", icon: Bell },
    ],
  },
];

export const DELIVERY_NAV: NavSection[] = [
  {
    items: [
      { label: "Today", href: "/delivery", icon: LayoutDashboard },
      { label: "All tasks", href: "/delivery/tasks", icon: ClipboardList },
      { label: "Maintenance visits", href: "/delivery/maintenance", icon: Hammer },
      { label: "Notifications", href: "/delivery/notifications", icon: Bell },
    ],
  },
];

export const CUSTOMER_NAV: NavSection[] = [
  {
    items: [
      { label: "Overview", href: "/customer", icon: Home },
      { label: "My rentals", href: "/customer/rentals", icon: CalendarClock },
      { label: "My orders", href: "/customer/orders", icon: ShoppingBag },
      { label: "Payments", href: "/customer/payments", icon: Coins },
      { label: "Maintenance", href: "/customer/maintenance", icon: Wrench },
      { label: "Wishlist", href: "/customer/wishlist", icon: Heart },
      { label: "Reviews", href: "/customer/reviews", icon: Star },
      { label: "Addresses", href: "/customer/addresses", icon: MapPin },
      { label: "Notifications", href: "/customer/notifications", icon: Bell },
      { label: "Profile & settings", href: "/customer/profile", icon: Settings },
      { label: "Support", href: "/customer/support", icon: LifeBuoy },
    ],
  },
];
