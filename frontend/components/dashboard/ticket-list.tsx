"use client";

import { useState } from "react";
import { PageHeader } from "./page-header";
import { ResourceList } from "./resource-list";
import { StatusBadge } from "./status-badge";
import { MaintenancePanel, type Ticket } from "./maintenance-panel";
import { formatDate, humanize } from "@/lib/format";

/** Shared ticket list for admin and vendor dashboards. */
export function TicketList({ base, staffEndpoint, title, description }: { base: string; staffEndpoint: string; title: string; description: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title={title} description={description} />
      <ResourceList<Ticket>
        queryKey={`${base}-list`}
        endpoint={base}
        filters={[{ param: "status", label: "Status", options: ["open", "assigned", "in_progress", "waiting_for_customer", "resolved", "closed", "rejected"].map((value) => ({ value })) }]}
        onRowClick={(r) => setOpen(r._id)}
        columns={[
          { key: "ticket", header: "Ticket", cell: (r) => <span><span className="font-medium">{r.ticketNumber}</span><span className="block text-xs text-muted-foreground">{humanize(r.category)}</span></span> },
          { key: "product", header: "Product", cell: (r) => <span>{r.product?.name}<span className="block text-xs text-muted-foreground">{r.rental?.rentalNumber}</span></span>, hideBelow: "sm" },
          { key: "tech", header: "Technician", cell: (r) => r.assignee?.name ?? "—", hideBelow: "md" },
          { key: "opened", header: "Opened", cell: (r) => formatDate(r.createdAt), hideBelow: "lg" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ title: "No tickets" }}
      />
      <MaintenancePanel base={base} id={open} onClose={() => setOpen(null)} staffEndpoint={staffEndpoint} />
    </>
  );
}
