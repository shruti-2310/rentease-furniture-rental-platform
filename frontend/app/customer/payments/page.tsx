"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { MockPayButton } from "@/components/dashboard/mock-pay";
import { formatDate, formatPaise, humanize } from "@/lib/format";

interface Row { _id: string; paymentNumber: string; purpose: string; status: string; amountPaise: number; depositPaise: number; taxPaise: number; refundedPaise: number; dueDate?: string; billingMonth?: number; createdAt: string; isSimulated: boolean; order?: { orderNumber: string } }

export default function MyPaymentsPage() {
  return (
    <>
      <PageHeader title="Payments" description="Checkout payments, monthly rent and any balances. Deposits are refundable and shown separately." />
      <ResourceList<Row>
        queryKey="my-payments"
        endpoint="/payments"
        columns={[
          { key: "p", header: "Payment", cell: (r) => <span><span className="font-medium">{r.billingMonth ? `Month ${r.billingMonth} rent` : humanize(r.purpose)}</span><span className="block text-xs text-muted-foreground">{r.paymentNumber}{r.order ? ` · ${r.order.orderNumber}` : ""}</span></span> },
          { key: "d", header: "Due / date", cell: (r) => formatDate(r.dueDate ?? r.createdAt), hideBelow: "sm" },
          { key: "a", header: "Amount", className: "text-right tabular-nums", cell: (r) => <span>{formatPaise(r.amountPaise)}<span className="block text-xs text-muted-foreground">{r.depositPaise ? `incl. ${formatPaise(r.depositPaise)} deposit` : r.taxPaise ? `incl. ${formatPaise(r.taxPaise)} GST` : ""}{r.refundedPaise ? ` · ${formatPaise(r.refundedPaise)} refunded` : ""}</span></span> },
          { key: "s", header: "Status", cell: (r) => <span className="flex flex-col items-start gap-1"><StatusBadge status={r.status} />{r.isSimulated && <span className="text-[10px] text-muted-foreground uppercase">Simulated</span>}</span> },
          {
            key: "x",
            header: "",
            className: "text-right",
            cell: (r) => r.purpose !== "order" && ["pending", "failed"].includes(r.status) && <MockPayButton paymentId={r._id} amountPaise={r.amountPaise} invalidate={[["my-payments"], ["customer-dashboard"]]} />,
          },
        ]}
        empty={{ title: "No payments yet" }}
      />
    </>
  );
}
