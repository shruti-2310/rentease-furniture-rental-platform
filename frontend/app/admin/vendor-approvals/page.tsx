"use client";

import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { ActionButton } from "@/components/dashboard/action-button";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import type { VendorRow } from "../vendors/page";

const KEYS = [["admin-vendor-approvals"], ["admin-vendors"], ["admin-dashboard"]];

export default function VendorApprovalsPage() {
  return (
    <>
      <PageHeader title="Vendor approvals" description="Applications waiting for review. Check business details before approving." />
      <ResourceList<VendorRow>
        queryKey="admin-vendor-approvals"
        endpoint="/admin/vendors"
        baseQuery={{ status: "pending" }}
        columns={[
          { key: "name", header: "Business", cell: (r) => <span><Link href={`/admin/vendors/${r._id}`} className="font-medium hover:underline">{r.businessName}</Link><span className="block text-xs text-muted-foreground">{r.user?.name} · {r.contactEmail}</span></span> },
          { key: "cities", header: "Cities", cell: (r) => r.serviceAreas?.map((c) => c.name).join(", ") || "—", hideBelow: "md" },
          { key: "applied", header: "Applied", cell: (r) => formatDate(r.createdAt), hideBelow: "sm" },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (r) => (
              <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                <Button asChild size="sm" variant="ghost"><Link href={`/admin/vendors/${r._id}`}>Details</Link></Button>
                <ActionButton label="Reject" variant="outline" path={`/admin/vendors/${r._id}/reject`} reason="required" confirm={{ title: `Reject ${r.businessName}?`, description: "The vendor sees this reason.", confirmLabel: "Reject" }} successMessage="Application rejected" invalidate={KEYS} />
                <ActionButton label="Approve" path={`/admin/vendors/${r._id}/approve`} confirm={{ title: `Approve ${r.businessName}?` }} successMessage="Vendor approved" invalidate={KEYS} />
              </div>
            ),
          },
        ]}
        empty={{ title: "No applications waiting", description: "New vendor applications will appear here." }}
      />
    </>
  );
}
