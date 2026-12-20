"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { formatBps, formatMonth, formatPaise } from "@/lib/format";

interface CommissionRow {
  _id: string;
  period: string;
  grossPaise: number;
  commissionBps: number;
  commissionPaise: number;
  netVendorPaise: number;
  settlement: string | null;
  vendor?: { businessName: string };
  orderItem?: { productSnapshot?: { name?: string } };
}
interface CommissionData { items: CommissionRow[]; totals: { grossPaise: number; commissionPaise: number; netPaise: number } }

export default function CommissionsPage() {
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7);
  });
  return (
    <>
      <PageHeader title="Commissions" description="Platform commission on every rent payment (after discounts). Delivery and installation pass through to vendors." />
      <ResourceList<CommissionRow>
        queryKey="admin-commissions"
        endpoint="/admin/commissions"
        select={(d) => (d as CommissionData).items}
        filters={[{ param: "period", label: "Month", options: months.map((m) => ({ value: m, label: formatMonth(m) })) }]}
        footer={(d) => {
          const t = (d as CommissionData).totals;
          return (
            <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 border-t bg-muted/30 px-3 py-2.5 text-sm">
              <span>Gross <span className="font-medium tabular-nums">{formatPaise(t.grossPaise)}</span></span>
              <span>Commission <span className="font-medium tabular-nums">{formatPaise(t.commissionPaise)}</span></span>
              <span>Vendor earnings <span className="font-medium tabular-nums">{formatPaise(t.netPaise)}</span></span>
            </div>
          );
        }}
        columns={[
          { key: "v", header: "Vendor", cell: (r) => <span><span className="font-medium">{r.vendor?.businessName}</span><span className="block text-xs text-muted-foreground">{r.orderItem?.productSnapshot?.name}</span></span> },
          { key: "p", header: "Month", cell: (r) => formatMonth(r.period), hideBelow: "sm" },
          { key: "g", header: "Gross", className: "text-right tabular-nums", cell: (r) => formatPaise(r.grossPaise) },
          { key: "r", header: "Rate", className: "text-right", cell: (r) => formatBps(r.commissionBps), hideBelow: "md" },
          { key: "c", header: "Commission", className: "text-right tabular-nums", cell: (r) => formatPaise(r.commissionPaise) },
          { key: "n", header: "Vendor gets", className: "text-right tabular-nums", cell: (r) => formatPaise(r.netVendorPaise), hideBelow: "md" },
          { key: "s", header: "Settled", cell: (r) => (r.settlement ? "Yes" : "Not yet"), hideBelow: "lg" },
        ]}
      />
    </>
  );
}
