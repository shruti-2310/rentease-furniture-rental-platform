"use client";

import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ActionButton } from "@/components/dashboard/action-button";
import { formatDate, formatPaise } from "@/lib/format";

interface Ext { _id: string; requestedMonths: number; currentEndDate: string; newEndDate: string; monthlyRentPaise: number; additionalRentPaise: number; status: string; decisionNote?: string; createdAt: string; rental?: { _id: string; rentalNumber: string } }
const KEYS = [["vendor-extensions"], ["vendor-dashboard"]];

export default function VendorExtensionsPage() {
  return (
    <>
      <PageHeader title="Extensions" description="Customers asking to keep a product longer. Approval re-checks that the unit isn't booked afterwards." />
      <ResourceList<Ext>
        queryKey="vendor-extensions"
        endpoint="/vendor/extensions"
        filters={[{ param: "status", label: "Status", options: ["pending", "approved", "rejected", "cancelled"].map((value) => ({ value })) }]}
        columns={[
          { key: "r", header: "Rental", cell: (r) => r.rental && <Link href={`/vendor/rentals/${r.rental._id}`} className="font-medium hover:underline">{r.rental.rentalNumber}</Link> },
          { key: "x", header: "Request", cell: (r) => <span>+{r.requestedMonths} month(s)<span className="block text-xs text-muted-foreground">{formatDate(r.currentEndDate)} → {formatDate(r.newEndDate)}</span></span> },
          { key: "m", header: "Rent", cell: (r) => <span>{formatPaise(r.monthlyRentPaise)}/mo<span className="block text-xs text-muted-foreground">{formatPaise(r.additionalRentPaise)} more in total</span></span>, hideBelow: "sm" },
          { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) =>
              r.status === "pending" && (
                <div className="flex justify-end gap-2">
                  <ActionButton label="Decline" size="xs" variant="outline" path={`/vendor/extensions/${r._id}/reject`} reason="required" confirm={{ title: "Decline extension?", confirmLabel: "Decline" }} successMessage="Extension declined" invalidate={KEYS} />
                  <ActionButton label="Approve" size="xs" path={`/vendor/extensions/${r._id}/approve`} successMessage="Extension approved" invalidate={KEYS} />
                </div>
              ),
          },
        ]}
        empty={{ title: "No extension requests" }}
      />
    </>
  );
}
