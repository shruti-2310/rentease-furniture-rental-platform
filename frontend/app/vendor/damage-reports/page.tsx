"use client";

import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise, humanize } from "@/lib/format";

interface ClaimRow { _id: string; claimNumber: string; status: string; description: string; claimedPaise: number; approvedPaise: number; createdAt: string; deductionAuthorizedBy?: string; rental?: { _id: string; rentalNumber: string } }

export default function VendorDamageReportsPage() {
  return (
    <>
      <PageHeader title="Damage reports" description="Claims opened at inspection. An admin reviews each one; charges are recovered only after the customer agrees or a dispute is resolved." />
      <ResourceList<ClaimRow>
        queryKey="vendor-claims"
        endpoint="/vendor/damage-claims"
        filters={[{ param: "status", label: "Status", options: ["submitted", "under_review", "approved", "partially_approved", "rejected", "disputed", "settled"].map((value) => ({ value })) }]}
        columns={[
          { key: "c", header: "Claim", cell: (r) => <span><span className="font-medium">{r.claimNumber}</span><span className="block text-xs text-muted-foreground">{formatDate(r.createdAt)}</span></span> },
          { key: "r", header: "Rental", cell: (r) => r.rental && <Link className="text-primary hover:underline" href={`/vendor/rentals/${r.rental._id}`}>{r.rental.rentalNumber}</Link>, hideBelow: "sm" },
          { key: "d", header: "Reported", cell: (r) => <span className="line-clamp-2 max-w-72">{r.description}</span>, hideBelow: "lg" },
          { key: "a", header: "Claimed / approved", className: "tabular-nums", cell: (r) => <span>{formatPaise(r.claimedPaise)}<span className="block text-xs text-muted-foreground">{r.approvedPaise ? formatPaise(r.approvedPaise) : "Awaiting review"}{r.deductionAuthorizedBy ? ` · ${humanize(r.deductionAuthorizedBy)}` : ""}</span></span> },
          { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ title: "No damage reports" }}
      />
    </>
  );
}
