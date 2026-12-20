"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatBps, formatDate, formatDateTime, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { Field } from "@/components/dashboard/detail-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BUSINESS_TYPE_LABEL, SERVICE_LABEL } from "@/lib/vendor";

interface VendorDetail {
  businessType?: string | null;
  servicesOffered?: string[];
  _id: string;
  businessName: string;
  legalName?: string;
  gstin?: string;
  pan?: string;
  description?: string;
  contactEmail: string;
  contactPhone: string;
  status: string;
  rejectionReason?: string;
  commissionBps: number | null;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  approvedAt?: string;
  approvedBy?: { name: string };
  address?: { line1?: string; line2?: string; postalCode?: string; city?: { name: string } };
  serviceAreas?: Array<{ name: string }>;
  bankDetails?: { accountName?: string; accountNumberLast4?: string; ifsc?: string };
  user?: { name: string; email: string; phone?: string; lastLoginAt?: string };
  productsByStatus: Record<string, number>;
}

export default function VendorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["admin-vendor", id], queryFn: () => api.get<VendorDetail>(`/admin/vendors/${id}`).then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const v = q.data;
  if (!v) return <Skeleton className="h-96 rounded-xl" />;
  const keys = [["admin-vendor", id], ["admin-vendors"], ["admin-dashboard"]];
  const base = `/admin/vendors/${v._id}`;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={v.businessName}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={v.status} /> Applied {formatDate(v.createdAt)}</span>}
        actions={
          <>
            {(v.status === "pending" || v.status === "rejected") && <ActionButton label="Approve" path={`${base}/approve`} confirm={{ title: `Approve ${v.businessName}?`, description: "They can submit products for review and receive bookings." }} successMessage="Vendor approved" invalidate={keys} />}
            {v.status === "pending" && <ActionButton label="Reject" variant="outline" path={`${base}/reject`} reason="required" confirm={{ title: "Reject application", description: "The vendor sees this reason.", confirmLabel: "Reject" }} successMessage="Application rejected" invalidate={keys} />}
            {v.status === "approved" && <ActionButton label="Suspend" variant="destructive" path={`${base}/suspend`} reason="required" confirm={{ title: `Suspend ${v.businessName}?`, description: "All their listings disappear from the marketplace until reactivated.", confirmLabel: "Suspend" }} successMessage="Vendor suspended" invalidate={keys} />}
            {v.status === "suspended" && <ActionButton label="Reactivate" path={`${base}/reactivate`} confirm={{ title: `Reactivate ${v.businessName}?` }} successMessage="Vendor reactivated" invalidate={keys} />}
          </>
        }
      />
      {v.rejectionReason && <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm"><span className="font-medium">Reason on record:</span> {v.rejectionReason}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-heading text-base font-semibold">Business</h2>
          <dl className="grid gap-2">
            <Field label="Legal name">{v.legalName || "—"}</Field>
            <Field label="GSTIN">{v.gstin || "—"}</Field>
            <Field label="PAN">{v.pan || "—"}</Field>
            <Field label="Address">{[v.address?.line1, v.address?.line2, v.address?.city?.name, v.address?.postalCode].filter(Boolean).join(", ") || "—"}</Field>
            <Field label="Rents out">{v.businessType ? BUSINESS_TYPE_LABEL[v.businessType] : "—"}</Field>
            <Field label="Services">{v.servicesOffered?.length ? v.servicesOffered.map((x) => SERVICE_LABEL[x] ?? x).join(", ") : "Delivery and pickup only"}</Field>
            <Field label="Cities served">{v.serviceAreas?.map((c) => c.name).join(", ") || "—"}</Field>
            <Field label="About">{v.description || "—"}</Field>
          </dl>
        </section>
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-heading text-base font-semibold">Contact & payouts</h2>
          <dl className="grid gap-2">
            <Field label="Owner">{v.user?.name} ({v.user?.email})</Field>
            <Field label="Business email">{v.contactEmail}</Field>
            <Field label="Phone">{v.contactPhone}</Field>
            <Field label="Last sign-in">{formatDateTime(v.user?.lastLoginAt)}</Field>
            <Field label="Bank account">{v.bankDetails?.accountNumberLast4 ? `${v.bankDetails.accountName} · ••••${v.bankDetails.accountNumberLast4} · ${v.bankDetails.ifsc}` : "Not added"}</Field>
            <Field label="Approved">{v.approvedAt ? `${formatDate(v.approvedAt)} by ${v.approvedBy?.name ?? "admin"}` : "—"}</Field>
          </dl>
        </section>
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-heading text-base font-semibold">Commission</h2>
            <FormDialog
              title="Commission rate"
              description="Leave empty to use the platform default."
              trigger={<Button size="sm" variant="outline">Change</Button>}
              fields={[{ name: "commissionBps", label: "Commission", type: "percent", hint: "Charged on rent after discounts" }]}
              initial={{ commissionBps: v.commissionBps === null ? "" : String(v.commissionBps / 100) }}
              path={`${base}/commission`}
              method="PATCH"
              transform={(b) => ({ commissionBps: b.commissionBps ?? null })}
              successMessage="Commission updated"
              invalidate={keys}
            />
          </div>
          <p className="font-heading text-2xl font-semibold">{v.commissionBps === null ? "Platform default" : formatBps(v.commissionBps)}</p>
          <p className="mt-1 text-sm text-muted-foreground">Rating {v.ratingAvg || "—"} ({v.ratingCount} reviews)</p>
        </section>
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-heading text-base font-semibold">Products</h2>
            <Button asChild size="sm" variant="outline"><Link href={`/admin/products?vendor=${v._id}`}>View products</Link></Button>
          </div>
          <ul className="flex flex-wrap gap-2 text-sm">
            {Object.keys(v.productsByStatus).length === 0 && <li className="text-muted-foreground">No products yet.</li>}
            {Object.entries(v.productsByStatus).map(([s, n]) => <li key={s} className="rounded-lg border px-3 py-1.5">{humanize(s)}: <span className="font-medium">{n}</span></li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
