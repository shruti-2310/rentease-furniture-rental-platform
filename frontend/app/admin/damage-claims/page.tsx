"use client";

import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { Button } from "@/components/ui/button";
import { formatDate, formatPaise } from "@/lib/format";

interface ClaimRow {
  _id: string;
  claimNumber: string;
  status: string;
  description: string;
  claimedPaise: number;
  approvedPaise: number;
  createdAt: string;
  rental?: { _id: string; rentalNumber: string; depositPaise: number };
  vendor?: { businessName: string };
  customer?: { name: string };
}

export default function DamageClaimsPage() {
  return (
    <>
      <PageHeader
        title="Damage claims"
        description="Review evidence and set the approved amount. Nothing is deducted until the customer accepts, or a dispute is resolved by an admin."
      />
      <ResourceList<ClaimRow>
        queryKey="admin-claims"
        endpoint="/admin/damage-claims"
        filters={[{ param: "status", label: "Status", options: ["submitted", "under_review", "approved", "partially_approved", "rejected", "disputed", "settled"].map((value) => ({ value })) }]}
        columns={[
          { key: "claim", header: "Claim", cell: (r) => <span><span className="font-medium">{r.claimNumber}</span><span className="block text-xs text-muted-foreground">{formatDate(r.createdAt)}</span></span> },
          { key: "who", header: "Vendor → customer", cell: (r) => <span>{r.vendor?.businessName}<span className="block text-xs text-muted-foreground">{r.customer?.name}</span></span>, hideBelow: "sm" },
          { key: "desc", header: "Reported", cell: (r) => <span className="line-clamp-2 max-w-64">{r.description}</span>, hideBelow: "lg" },
          { key: "amount", header: "Claimed / approved", className: "tabular-nums", cell: (r) => <span>{formatPaise(r.claimedPaise)}<span className="block text-xs text-muted-foreground">{r.approvedPaise ? formatPaise(r.approvedPaise) : "—"} · deposit {formatPaise(r.rental?.depositPaise)}</span></span> },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (r) => (
              <div className="flex justify-end gap-2">
                {r.rental && <Button asChild size="xs" variant="ghost"><Link href={`/admin/rentals/${r.rental._id}`}>Evidence</Link></Button>}
                {["submitted", "under_review", "approved", "partially_approved"].includes(r.status) && (
                  <FormDialog
                    title={`Decide ${r.claimNumber}`}
                    description={`Claimed ${formatPaise(r.claimedPaise)}. Enter 0 to reject the claim; the deposit is then refunded in full.`}
                    trigger={<Button size="xs">Decide</Button>}
                    fields={[
                      { name: "approvedPaise", label: "Approved amount", type: "money", required: true },
                      { name: "note", label: "Decision note (shown to the customer)", type: "textarea", required: true },
                    ]}
                    initial={{ approvedPaise: String(r.claimedPaise / 100) }}
                    path={`/admin/damage-claims/${r._id}/decide`}
                    submitLabel="Record decision"
                    successMessage="Decision recorded"
                    invalidate={[["admin-claims"], ["admin-dashboard"]]}
                  />
                )}
              </div>
            ),
          },
        ]}
      />
    </>
  );
}
