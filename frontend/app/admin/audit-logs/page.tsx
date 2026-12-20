"use client";

import { useState } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { DetailSheet } from "@/components/dashboard/detail-sheet";
import { formatDateTime, humanize } from "@/lib/format";

interface LogRow {
  _id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole: string;
  note?: string;
  before?: unknown;
  after?: unknown;
  createdAt: string;
  actor?: { name: string; email: string } | null;
}

export default function AuditLogsPage() {
  const [open, setOpen] = useState<LogRow | null>(null);
  return (
    <>
      <PageHeader title="Audit logs" description="Append-only record of financial and status changes." />
      <ResourceList<LogRow>
        queryKey="admin-audit"
        endpoint="/admin/audit-logs"
        search={{ param: "action", placeholder: "Action prefix, e.g. payment. or rental." }}
        filters={[{ param: "entityType", label: "Record type", options: ["Order", "Rental", "Payment", "Vendor", "Product", "User", "DamageClaim", "Dispute", "VendorSettlement", "Coupon", "InventoryUnit", "MaintenanceTicket", "PlatformSetting"].map((value) => ({ value, label: value })) }]}
        onRowClick={setOpen}
        columns={[
          { key: "when", header: "When", cell: (r) => formatDateTime(r.createdAt) },
          { key: "action", header: "Action", cell: (r) => <span className="font-mono text-xs">{r.action}</span> },
          { key: "who", header: "By", cell: (r) => (r.actor ? `${r.actor.name} (${humanize(r.actorRole)})` : "System"), hideBelow: "sm" },
          { key: "entity", header: "Record", cell: (r) => `${r.entityType} …${r.entityId.slice(-6)}`, hideBelow: "md" },
          { key: "note", header: "Note", cell: (r) => <span className="line-clamp-1 max-w-64 text-muted-foreground">{r.note ?? ""}</span>, hideBelow: "lg" },
        ]}
      />
      <DetailSheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)} title={open?.action ?? ""} description={open && `${formatDateTime(open.createdAt)} · ${open.entityType} ${open.entityId}`}>
        {open && (
          <>
            {open.note && <p className="text-sm">{open.note}</p>}
            {(["before", "after"] as const).map((k) => open[k] !== undefined && (
              <div key={k}>
                <p className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{k}</p>
                <pre className="max-h-72 overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(open[k], null, 2)}</pre>
              </div>
            ))}
          </>
        )}
      </DetailSheet>
    </>
  );
}
