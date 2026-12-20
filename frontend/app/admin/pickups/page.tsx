"use client";

import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, humanize } from "@/lib/format";

interface PickupRow {
  _id: string;
  status: string;
  scheduledDate?: string;
  slotLabel?: string;
  rental: string;
  address: { fullName: string; areaName?: string; cityName: string };
  vendor?: { businessName: string };
  staff?: { name: string } | null;
  inspection?: { conditionGrade?: string; damageFound?: boolean };
}

export default function AdminPickupsPage() {
  return (
    <>
      <PageHeader title="Pickups & returns" description="Collections at the end of rentals, through inspection." />
      <ResourceList<PickupRow>
        queryKey="admin-pickups"
        endpoint="/admin/pickups"
        filters={[{ param: "status", label: "Status", options: ["pending", "assigned", "scheduled", "picked_up", "inspection_pending", "completed"].map((value) => ({ value })) }]}
        columns={[
          { key: "date", header: "Pickup", cell: (r) => <span><span className="font-medium">{formatDate(r.scheduledDate)}</span><span className="block text-xs text-muted-foreground">{r.slotLabel ?? "Time to confirm"}</span></span> },
          { key: "from", header: "Customer", cell: (r) => <span>{r.address.fullName}<span className="block text-xs text-muted-foreground">{r.address.areaName ?? ""} {r.address.cityName}</span></span> },
          { key: "vendor", header: "Vendor", cell: (r) => r.vendor?.businessName, hideBelow: "md" },
          { key: "staff", header: "Staff", cell: (r) => r.staff?.name ?? "—", hideBelow: "lg" },
          { key: "inspection", header: "Inspection", cell: (r) => (r.inspection?.conditionGrade ? `${humanize(r.inspection.conditionGrade)}${r.inspection.damageFound ? " · damage" : ""}` : "—"), hideBelow: "sm" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          { key: "open", header: "", cell: (r) => <Link href={`/admin/rentals/${r.rental}`} className="text-sm text-primary hover:underline">Rental</Link> },
        ]}
      />
    </>
  );
}
