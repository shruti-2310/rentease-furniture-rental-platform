"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatPaise, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { DetailSheet, Field, Section } from "@/components/dashboard/detail-sheet";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface DisputeRow {
  _id: string;
  disputeNumber: string;
  status: string;
  subject: string;
  description: string;
  createdAt: string;
  resolution?: string;
  decidedPaise?: number;
  raisedBy?: { name: string; role: string };
  rental?: string;
  damageClaim?: { _id: string; claimNumber: string; claimedPaise: number; approvedPaise: number; description: string; decision?: { note?: string } } | null;
  evidence?: Array<{ url: string }>;
}

function DisputeSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ["admin-dispute", id], queryFn: () => api.get<DisputeRow>(`/admin/disputes/${id}`).then((r) => r.data), enabled: Boolean(id) });
  const d = q.data;
  return (
    <DetailSheet open={Boolean(id)} onOpenChange={(o) => !o && onClose()} title={d ? `${d.disputeNumber}: ${d.subject}` : "Dispute"} description={d && <StatusBadge status={d.status} />}>
      {!d ? <Skeleton className="h-64" /> : (
        <>
          <dl className="grid gap-2">
            <Field label="Raised">{formatDateTime(d.createdAt)}</Field>
            <Field label="Customer says">{d.description}</Field>
          </dl>
          {d.damageClaim && (
            <Section title="Damage claim">
              <dl className="grid gap-2">
                <Field label="Claim">{d.damageClaim.claimNumber}</Field>
                <Field label="Vendor reported">{d.damageClaim.description}</Field>
                <Field label="Claimed">{formatPaise(d.damageClaim.claimedPaise)}</Field>
                <Field label="Admin review">{d.damageClaim.approvedPaise ? `${formatPaise(d.damageClaim.approvedPaise)}: ${d.damageClaim.decision?.note ?? ""}` : "Not reviewed"}</Field>
              </dl>
            </Section>
          )}
          {d.status === "resolved" ? (
            <Section title="Resolution"><p className="text-sm">{d.resolution}{d.decidedPaise !== undefined && ` · customer pays ${formatPaise(d.decidedPaise)}`}</p></Section>
          ) : (
            <FormDialog
              title="Resolve dispute"
              description={d.damageClaim ? "The decided amount is deducted from the deposit (the rest is refunded). Enter 0 to waive the charge." : undefined}
              trigger={<Button className="w-fit">Resolve</Button>}
              fields={[
                ...(d.damageClaim ? [{ name: "decidedPaise", label: "Customer pays", type: "money" as const, required: true }] : []),
                { name: "resolution", label: "Resolution (sent to the customer)", type: "textarea" as const, required: true },
              ]}
              path={`/admin/disputes/${d._id}/resolve`}
              submitLabel="Resolve and settle"
              successMessage="Dispute resolved"
              invalidate={[["admin-dispute", id], ["admin-disputes"]]}
            />
          )}
        </>
      )}
    </DetailSheet>
  );
}

export default function DisputesPage() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Disputes" description="Customer disputes about damage charges and other issues. A resolution here is the authorised decision for deductions." />
      <ResourceList<DisputeRow>
        queryKey="admin-disputes"
        endpoint="/admin/disputes"
        filters={[{ param: "status", label: "Status", options: ["open", "investigating", "resolved", "closed"].map((value) => ({ value })) }]}
        onRowClick={(r) => setOpen(r._id)}
        columns={[
          { key: "d", header: "Dispute", cell: (r) => <span><span className="font-medium">{r.disputeNumber}</span><span className="block text-xs text-muted-foreground">{r.subject}</span></span> },
          { key: "by", header: "Raised by", cell: (r) => `${r.raisedBy?.name ?? ""} (${humanize(r.raisedBy?.role)})`, hideBelow: "sm" },
          { key: "date", header: "Opened", cell: (r) => formatDate(r.createdAt), hideBelow: "md" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ title: "No disputes", description: "Disputes appear when a customer contests a charge." }}
      />
      <DisputeSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}
