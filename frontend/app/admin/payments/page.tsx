"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise, humanize } from "@/lib/format";

interface PaymentRow {
  _id: string;
  paymentNumber: string;
  purpose: string;
  status: string;
  amountPaise: number;
  depositPaise: number;
  taxPaise: number;
  refundedPaise: number;
  gateway: string;
  isSimulated: boolean;
  dueDate?: string;
  createdAt: string;
  failureReason?: string;
  customer?: { name: string; email: string };
  order?: { orderNumber: string };
  rental?: { rentalNumber: string };
}

export default function AdminPaymentsPage() {
  return (
    <>
      <PageHeader title="Payments" description="Checkout payments, monthly rent bills and damage balances. Simulated (mock gateway) payments are labelled." />
      <ResourceList<PaymentRow>
        queryKey="admin-payments"
        endpoint="/admin/payments"
        search={{ placeholder: "Payment number" }}
        filters={[
          { param: "status", label: "Status", options: ["pending", "processing", "successful", "failed", "refunded", "partially_refunded"].map((value) => ({ value })) },
          { param: "purpose", label: "Purpose", options: ["order", "monthly_rent", "extension", "late_fee", "damage", "early_return"].map((value) => ({ value })) },
        ]}
        columns={[
          { key: "p", header: "Payment", cell: (r) => <span><span className="font-medium">{r.paymentNumber}</span><span className="block text-xs text-muted-foreground">{r.order?.orderNumber ?? r.rental?.rentalNumber}</span></span> },
          { key: "c", header: "Customer", cell: (r) => r.customer?.name, hideBelow: "sm" },
          { key: "purpose", header: "Purpose", cell: (r) => humanize(r.purpose), hideBelow: "md" },
          { key: "date", header: "Date / due", cell: (r) => formatDate(r.dueDate ?? r.createdAt), hideBelow: "lg" },
          {
            key: "amount",
            header: "Amount",
            className: "text-right tabular-nums",
            cell: (r) => (
              <span>
                {formatPaise(r.amountPaise)}
                <span className="block text-xs text-muted-foreground">{r.depositPaise ? `incl. ${formatPaise(r.depositPaise)} deposit` : r.taxPaise ? `incl. ${formatPaise(r.taxPaise)} GST` : ""}{r.refundedPaise ? ` · ${formatPaise(r.refundedPaise)} refunded` : ""}</span>
              </span>
            ),
          },
          { key: "status", header: "Status", cell: (r) => <span className="flex flex-col items-start gap-1"><StatusBadge status={r.status} />{r.isSimulated && <span className="text-[10px] text-muted-foreground uppercase">Simulated</span>}{r.failureReason && <span className="max-w-48 text-xs text-destructive">{r.failureReason}</span>}</span> },
        ]}
      />
    </>
  );
}
