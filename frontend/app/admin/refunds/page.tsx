"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise, humanize } from "@/lib/format";

interface RefundRow {
  _id: string;
  kind: string;
  grossPaise: number;
  amountPaise: number;
  deductions: Array<{ reason: string; amountPaise: number }>;
  status: string;
  isSimulated: boolean;
  note?: string;
  processedAt?: string;
  customer?: { name: string };
  order?: { orderNumber: string };
  rental?: { rentalNumber: string };
}

export default function AdminRefundsPage() {
  return (
    <>
      <PageHeader title="Refunds" description="Cancellation refunds and deposit settlements, with every deduction itemised." />
      <ResourceList<RefundRow>
        queryKey="admin-refunds"
        endpoint="/admin/refunds"
        filters={[{ param: "kind", label: "Type", options: [{ value: "deposit", label: "Deposit settlement" }, { value: "cancellation" }, { value: "other" }] }]}
        columns={[
          { key: "ref", header: "For", cell: (r) => <span><span className="font-medium">{r.rental?.rentalNumber ?? r.order?.orderNumber}</span><span className="block text-xs text-muted-foreground">{humanize(r.kind)} · {formatDate(r.processedAt)}</span></span> },
          { key: "c", header: "Customer", cell: (r) => r.customer?.name, hideBelow: "sm" },
          { key: "d", header: "Deductions", cell: (r) => (r.deductions.length ? <ul className="text-xs">{r.deductions.map((d, i) => <li key={i}>{d.reason}: −{formatPaise(d.amountPaise)}</li>)}</ul> : <span className="text-muted-foreground">None</span>), hideBelow: "md" },
          { key: "amt", header: "Refunded", className: "text-right tabular-nums", cell: (r) => <span>{formatPaise(r.amountPaise)}{r.grossPaise !== r.amountPaise && <span className="block text-xs text-muted-foreground">of {formatPaise(r.grossPaise)}</span>}</span> },
          { key: "s", header: "Status", cell: (r) => <span className="flex flex-col items-start gap-1"><StatusBadge status={r.status} />{r.isSimulated && <span className="text-[10px] text-muted-foreground uppercase">Simulated</span>}</span> },
        ]}
      />
    </>
  );
}
