"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { Button } from "@/components/ui/button";
import { formatDate, formatMonth, formatPaise } from "@/lib/format";

interface SettlementRow {
  _id: string;
  period: string;
  grossPaise: number;
  commissionPaise: number;
  netPayablePaise: number;
  status: string;
  paidAt?: string;
  reference?: string;
  vendor?: { businessName: string };
}

const KEYS = [["admin-settlements"]];

export default function SettlementsPage() {
  const thisMonth = new Date().toISOString().slice(0, 7);
  return (
    <>
      <PageHeader
        title="Vendor settlements"
        description="Monthly payouts: rent after commission, plus delivery, installation and fees retained from deposits. Re-generating rebuilds pending settlements; paid ones never change."
        actions={
          <FormDialog
            title="Generate settlements"
            description="Builds or rebuilds each vendor's pending settlement for the month."
            trigger={<Button size="sm">Generate</Button>}
            fields={[{ name: "period", label: "Month (YYYY-MM)", type: "text", required: true, placeholder: thisMonth }]}
            initial={{ period: thisMonth }}
            path="/admin/settlements/generate"
            submitLabel="Generate"
            successMessage="Settlements generated"
            invalidate={KEYS}
          />
        }
      />
      <ResourceList<SettlementRow>
        queryKey="admin-settlements"
        endpoint="/admin/settlements"
        filters={[{ param: "status", label: "Status", options: ["pending", "processing", "paid", "on_hold"].map((value) => ({ value })) }]}
        columns={[
          { key: "v", header: "Vendor", cell: (r) => <span><span className="font-medium">{r.vendor?.businessName}</span><span className="block text-xs text-muted-foreground">{formatMonth(r.period)}</span></span> },
          { key: "g", header: "Gross", className: "text-right tabular-nums", cell: (r) => formatPaise(r.grossPaise), hideBelow: "md" },
          { key: "c", header: "Commission", className: "text-right tabular-nums", cell: (r) => formatPaise(r.commissionPaise), hideBelow: "md" },
          { key: "n", header: "Payable", className: "text-right font-medium tabular-nums", cell: (r) => formatPaise(r.netPayablePaise) },
          { key: "s", header: "Status", cell: (r) => <span><StatusBadge status={r.status} />{r.reference && <span className="block text-xs text-muted-foreground">{r.reference} · {formatDate(r.paidAt)}</span>}</span> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) =>
              r.status !== "paid" && (
                <FormDialog
                  title={`Mark ${r.vendor?.businessName} paid`}
                  description={`${formatPaise(r.netPayablePaise)} for ${formatMonth(r.period)}. Record the bank transfer reference.`}
                  trigger={<Button size="xs" variant="outline">Mark paid</Button>}
                  fields={[{ name: "reference", label: "Payout reference (e.g. NEFT UTR)", type: "text", required: true }]}
                  path={`/admin/settlements/${r._id}/mark-paid`}
                  submitLabel="Mark paid"
                  successMessage="Settlement marked as paid"
                  invalidate={KEYS}
                />
              ),
          },
        ]}
        empty={{ title: "No settlements yet", description: "Generate settlements for a month to see vendor payouts." }}
      />
    </>
  );
}
