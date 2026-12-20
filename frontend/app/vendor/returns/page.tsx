"use client";

import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ActionButton } from "@/components/dashboard/action-button";
import { StaffPicker } from "@/components/dashboard/staff-picker";
import { InspectionForm } from "@/components/dashboard/inspection-form";
import { Button } from "@/components/ui/button";
import { formatDate, formatPaise, humanize } from "@/lib/format";

interface ReturnRow { _id: string; type: string; status: string; preferredPickupDate: string; earlyReturnFeePaise: number; reason?: string; rental?: { _id: string; rentalNumber: string; endDate: string } }
interface PickupRow { _id: string; status: string; scheduledDate?: string; slotLabel?: string; staff?: { name: string } | null; rental?: { _id: string; rentalNumber: string } }

const KEYS = [["vendor-returns"], ["vendor-pickups"], ["vendor-dashboard"]];

export default function VendorReturnsPage() {
  return (
    <div className="grid gap-8">
      <section>
        <PageHeader title="Return requests" description="Confirm returns to create a pickup. Early returns carry the fee set in your product's policy." />
        <ResourceList<ReturnRow>
          queryKey="vendor-returns"
          endpoint="/vendor/returns"
          filters={[{ param: "status", label: "Status", options: ["requested", "confirmed", "pickup_scheduled", "completed", "rejected", "cancelled"].map((value) => ({ value })) }]}
          columns={[
            { key: "r", header: "Rental", cell: (r) => r.rental && <Link className="font-medium hover:underline" href={`/vendor/rentals/${r.rental._id}`}>{r.rental.rentalNumber}</Link> },
            { key: "t", header: "Type", cell: (r) => <span>{humanize(r.type)}<span className="block text-xs text-muted-foreground">{r.earlyReturnFeePaise ? `fee ${formatPaise(r.earlyReturnFeePaise)}` : `ends ${formatDate(r.rental?.endDate)}`}</span></span> },
            { key: "d", header: "Pickup wanted", cell: (r) => <span>{formatDate(r.preferredPickupDate)}{r.reason && <span className="block max-w-48 truncate text-xs text-muted-foreground">“{r.reason}”</span>}</span>, hideBelow: "sm" },
            { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            {
              key: "a",
              header: "",
              className: "text-right",
              cell: (r) =>
                r.status === "requested" && (
                  <div className="flex justify-end gap-2">
                    <ActionButton label="Decline" size="xs" variant="outline" path={`/vendor/returns/${r._id}/reject`} reason="required" confirm={{ title: "Decline the return?", confirmLabel: "Decline" }} successMessage="Return declined" invalidate={KEYS} />
                    <ActionButton label="Confirm" size="xs" path={`/vendor/returns/${r._id}/confirm`} successMessage="Return confirmed. Schedule the pickup below." invalidate={KEYS} />
                  </div>
                ),
            },
          ]}
          empty={{ title: "No return requests" }}
        />
      </section>
      <section>
        <h2 className="mb-1 font-heading text-xl font-semibold">Pickups</h2>
        <p className="mb-4 text-sm text-muted-foreground">Assign staff to collect items, then record the inspection to settle the deposit.</p>
        <ResourceList<PickupRow>
          queryKey="vendor-pickups"
          pageParam="ppage"
          endpoint="/vendor/pickups"
          columns={[
            { key: "r", header: "Rental", cell: (r) => r.rental && <Link className="font-medium hover:underline" href={`/vendor/rentals/${r.rental._id}`}>{r.rental.rentalNumber}</Link> },
            { key: "d", header: "Pickup", cell: (r) => <span>{formatDate(r.scheduledDate)}<span className="block text-xs text-muted-foreground">{r.slotLabel ?? "Time not set"}</span></span> },
            { key: "st", header: "Staff", cell: (r) => r.staff?.name ?? <span className="text-warning">Not assigned</span>, hideBelow: "sm" },
            { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            {
              key: "a",
              header: "",
              className: "text-right",
              cell: (r) => (
                <div className="flex justify-end gap-2">
                  {["pending", "assigned", "scheduled"].includes(r.status) && (
                    <StaffPicker trigger={<Button size="xs" variant={r.staff ? "outline" : "default"}>{r.staff ? "Reschedule" : "Schedule"}</Button>} title="Schedule pickup" description="Choose who collects the item and when." path={`/vendor/pickups/${r._id}/schedule`} dateField="pickup" invalidate={KEYS} successMessage="Pickup scheduled" />
                  )}
                  {r.status === "inspection_pending" && <InspectionForm path={`/vendor/pickups/${r._id}/inspection`} invalidate={KEYS} trigger={<Button size="xs">Record inspection</Button>} />}
                </div>
              ),
            },
          ]}
          empty={{ title: "No pickups yet" }}
        />
      </section>
    </div>
  );
}
