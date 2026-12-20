"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { DashboardShell } from "./dashboard-shell";
import { ADMIN_NAV, CUSTOMER_NAV, DELIVERY_NAV, VENDOR_NAV } from "./nav";

export function AdminShell({ children }: { children: ReactNode }) {
  return <DashboardShell role="admin" nav={ADMIN_NAV}>{children}</DashboardShell>;
}

export function VendorShell({ children }: { children: ReactNode }) {
  return (
    <DashboardShell
      role="vendor"
      nav={VENDOR_NAV}
      header={(me) =>
        me.vendor && me.vendor.status !== "approved" ? (
          <Badge variant="secondary" className="mr-1 hidden sm:inline-flex">
            Account {me.vendor.status}
          </Badge>
        ) : null
      }
    >
      {children}
    </DashboardShell>
  );
}

export function DeliveryShell({ children }: { children: ReactNode }) {
  return <DashboardShell role="delivery" nav={DELIVERY_NAV}>{children}</DashboardShell>;
}

export function CustomerShell({ children }: { children: ReactNode }) {
  return <DashboardShell role="customer" nav={CUSTOMER_NAV}>{children}</DashboardShell>;
}
