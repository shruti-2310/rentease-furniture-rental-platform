"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate } from "@/lib/format";

interface DeliveryRow {
  _id: string;
  status: string | null;
  scheduledDate: string;
  slotLabel?: string;
  failureReason?: string;
  address: { fullName: string; areaName?: string; cityName: string };
  vendor?: { businessName: string };
  staff?: { name: string } | null;
}

export default function AdminDeliveriesPage() {
  return (
    <>
      <PageHeader title="Deliveries" description="Monitor deliveries across vendors. Vendors assign their staff and reschedule." />
      <ResourceList<DeliveryRow>
        queryKey="admin-deliveries"
        endpoint="/admin/deliveries"
        filters={[{ param: "status", label: "Status", options: ["assigned", "accepted", "on_the_way", "arrived", "delivered", "failed", "rescheduled", "completed"].map((value) => ({ value })) }]}
        columns={[
          { key: "date", header: "Date", cell: (r) => <span><span className="font-medium">{formatDate(r.scheduledDate)}</span><span className="block text-xs text-muted-foreground">{r.slotLabel}</span></span> },
          { key: "to", header: "Customer", cell: (r) => <span>{r.address.fullName}<span className="block text-xs text-muted-foreground">{r.address.areaName ?? ""} {r.address.cityName}</span></span> },
          { key: "vendor", header: "Vendor", cell: (r) => r.vendor?.businessName, hideBelow: "md" },
          { key: "staff", header: "Staff", cell: (r) => r.staff?.name ?? <span className="text-warning">Not assigned</span>, hideBelow: "sm" },
          { key: "status", header: "Status", cell: (r) => <span><StatusBadge status={r.status ?? "unassigned"} />{r.failureReason && <span className="block text-xs text-destructive">{r.failureReason}</span>}</span> },
        ]}
      />
    </>
  );
}
