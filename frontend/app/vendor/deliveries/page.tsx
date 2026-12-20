"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { StaffPicker } from "@/components/dashboard/staff-picker";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";

interface DeliveryRow {
  _id: string;
  status: string | null;
  scheduledDate: string;
  slotLabel?: string;
  installation: boolean;
  failureReason?: string;
  address: { fullName: string; phone: string; line1: string; areaName?: string; cityName: string; city?: string };
  staff?: { name: string; phone?: string } | null;
  orderItem?: { productSnapshot?: { name?: string } };
}

const KEYS = [["vendor-deliveries"], ["vendor-dashboard"]];

export default function VendorDeliveriesPage() {
  return (
    <>
      <PageHeader title="Deliveries" description="Assign staff to confirmed bookings. The rental starts when your staff marks the delivery done with a photo." />
      <ResourceList<DeliveryRow>
        queryKey="vendor-deliveries"
        endpoint="/vendor/deliveries"
        filters={[{ param: "status", label: "Status", options: ["unassigned", "assigned", "accepted", "on_the_way", "arrived", "delivered", "failed", "completed"].map((value) => ({ value })) }]}
        columns={[
          { key: "d", header: "When", cell: (r) => <span><span className="font-medium">{formatDate(r.scheduledDate)}</span><span className="block text-xs text-muted-foreground">{r.slotLabel}</span></span> },
          { key: "i", header: "Item", cell: (r) => <span>{r.orderItem?.productSnapshot?.name}{r.installation && <span className="block text-xs text-muted-foreground">Installation included</span>}</span> },
          { key: "to", header: "Customer", cell: (r) => <span>{r.address.fullName} · {r.address.phone}<span className="block text-xs text-muted-foreground">{r.address.line1}, {r.address.areaName ?? ""} {r.address.cityName}</span></span>, hideBelow: "md" },
          { key: "staff", header: "Staff", cell: (r) => r.staff?.name ?? <span className="text-warning">Not assigned</span>, hideBelow: "sm" },
          { key: "s", header: "Status", cell: (r) => <span><StatusBadge status={r.status ?? "unassigned"} />{r.failureReason && <span className="block max-w-48 text-xs text-destructive">{r.failureReason}</span>}</span> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) =>
              (!r.status || ["assigned", "accepted", "failed", "rescheduled"].includes(r.status)) && (
                <div className="flex justify-end gap-2">
                  <StaffPicker trigger={<Button size="xs">{r.staff ? "Reassign" : "Assign"}</Button>} title="Assign delivery" path={`/vendor/deliveries/${r._id}/assign`} invalidate={KEYS} successMessage="Delivery assigned" />
                  <StaffPicker trigger={<Button size="xs" variant="outline">Reschedule</Button>} title="Reschedule delivery" description="Pick a new date and slot. The customer is notified." path={`/vendor/deliveries/${r._id}/reschedule`} dateField="reschedule" slotCityId={r.address.city} invalidate={KEYS} successMessage="Delivery rescheduled" />
                </div>
              ),
          },
        ]}
        empty={{ title: "No deliveries", description: "Confirmed bookings create delivery tasks here." }}
      />
    </>
  );
}
