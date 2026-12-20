"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, humanize } from "@/lib/format";

interface UnitRow {
  _id: string;
  serialNumber: string;
  status: string;
  condition: string;
  notes?: string;
  updatedAt: string;
  product?: { name: string };
  vendor?: { businessName: string };
}

export default function AdminInventoryPage() {
  return (
    <>
      <PageHeader title="Inventory" description="Every physical unit across vendors. Vendors manage their own units; this view is for monitoring." />
      <ResourceList<UnitRow>
        queryKey="admin-inventory"
        endpoint="/admin/inventory"
        search={{ placeholder: "Search serial number" }}
        filters={[{ param: "status", label: "Status", options: ["available", "reserved", "rented", "inspection", "maintenance", "damaged", "retired"].map((value) => ({ value })) }]}
        columns={[
          { key: "serial", header: "Serial", cell: (r) => <span className="font-mono text-xs">{r.serialNumber}</span> },
          { key: "product", header: "Product", cell: (r) => <span><span className="font-medium">{r.product?.name}</span><span className="block text-xs text-muted-foreground">{r.vendor?.businessName}</span></span> },
          { key: "condition", header: "Condition", cell: (r) => humanize(r.condition), hideBelow: "md" },
          { key: "notes", header: "Notes", cell: (r) => r.notes || "—", hideBelow: "lg" },
          { key: "updated", header: "Updated", cell: (r) => formatDate(r.updatedAt), hideBelow: "lg" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
