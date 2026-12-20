"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ActionButton } from "@/components/dashboard/action-button";
import { formatDate, formatPaise } from "@/lib/format";

interface Booking {
  _id: string;
  status: string;
  tenureMonths: number;
  effectiveMonthlyRentPaise: number;
  depositPaise: number;
  installation: boolean;
  startDate: string;
  rejectionReason?: string;
  productSnapshot?: { name?: string; image?: string };
  unit?: { serialNumber: string };
  order?: { orderNumber: string; deliveryDate: string; deliverySlotLabel?: string; address?: { cityName?: string; areaName?: string; postalCode?: string } } | null;
  customer?: { name: string; phone?: string } | null;
}

const KEYS = [["vendor-bookings"], ["vendor-dashboard"]];

export default function VendorBookingsPage() {
  return (
    <>
      <PageHeader title="Bookings" description="Each row is one unit booked by a paid order. Confirm to create its delivery task; declining refunds the customer in full for that item." />
      <ResourceList<Booking>
        queryKey="vendor-bookings"
        endpoint="/vendor/bookings"
        filters={[{ param: "status", label: "Status", options: ["pending", "confirmed", "rejected", "cancelled", "delivered"].map((value) => ({ value })) }]}
        columns={[
          {
            key: "item",
            header: "Booking",
            cell: (r) => (
              <span className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.productSnapshot?.image && <img loading="lazy" decoding="async" src={r.productSnapshot.image} alt="" className="size-10 shrink-0 rounded-md border object-cover" />}
                <span className="min-w-0"><span className="block truncate font-medium">{r.productSnapshot?.name}</span><span className="block text-xs text-muted-foreground">{r.order?.orderNumber} · unit {r.unit?.serialNumber}</span></span>
              </span>
            ),
          },
          { key: "cust", header: "Customer", cell: (r) => <span>{r.customer?.name}<span className="block text-xs text-muted-foreground">{r.order?.address?.areaName ?? ""} {r.order?.address?.cityName}</span></span>, hideBelow: "sm" },
          { key: "delivery", header: "Delivery", cell: (r) => <span>{formatDate(r.order?.deliveryDate)}<span className="block text-xs text-muted-foreground">{r.order?.deliverySlotLabel}{r.installation ? " · install" : ""}</span></span>, hideBelow: "md" },
          { key: "plan", header: "Plan", cell: (r) => <span>{r.tenureMonths} mo · {formatPaise(r.effectiveMonthlyRentPaise)}/mo<span className="block text-xs text-muted-foreground">deposit {formatPaise(r.depositPaise)}</span></span>, hideBelow: "lg" },
          { key: "status", header: "Status", cell: (r) => <span><StatusBadge status={r.status} />{r.rejectionReason && <span className="block max-w-48 text-xs text-muted-foreground">{r.rejectionReason}</span>}</span> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) =>
              r.status === "pending" && (
                <div className="flex justify-end gap-2">
                  <ActionButton label="Decline" size="xs" variant="outline" path={`/vendor/bookings/${r._id}/reject`} reason="required" reasonLabel="Reason (sent to the customer)" confirm={{ title: "Decline this booking?", description: "The unit is released and the customer gets this item's payment back, deposit included.", confirmLabel: "Decline" }} successMessage="Booking declined and refunded" invalidate={KEYS} />
                  <ActionButton label="Confirm" size="xs" path={`/vendor/bookings/${r._id}/confirm`} successMessage="Booking confirmed. Assign a delivery next." invalidate={KEYS} />
                </div>
              ),
          },
        ]}
        empty={{ title: "No bookings", description: "Paid orders for your products appear here." }}
      />
    </>
  );
}
