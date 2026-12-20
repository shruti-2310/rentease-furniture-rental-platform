"use client";

import { useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { MaintenancePanel, type Ticket } from "@/components/dashboard/maintenance-panel";
import { formatDate, humanize } from "@/lib/format";

export default function TechnicianMaintenancePage() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Maintenance visits" description="Repair tickets assigned to you." />
      <ResourceList<Ticket>
        queryKey="/delivery/maintenance-list"
        endpoint="/delivery/maintenance"
        filters={[{ param: "status", label: "Status", options: ["assigned", "in_progress", "waiting_for_customer", "resolved", "closed"].map((value) => ({ value })) }]}
        onRowClick={(r) => setOpen(r._id)}
        columns={[
          { key: "t", header: "Ticket", cell: (r) => <span><span className="font-medium">{r.ticketNumber}</span><span className="block text-xs text-muted-foreground">{humanize(r.category)} · {r.product?.name}</span></span> },
          { key: "d", header: "Preferred", cell: (r) => formatDate(r.preferredDate), hideBelow: "sm" },
          { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ title: "No visits assigned" }}
      />
      <MaintenancePanel base="/delivery/maintenance" id={open} onClose={() => setOpen(null)} technician />
    </>
  );
}
