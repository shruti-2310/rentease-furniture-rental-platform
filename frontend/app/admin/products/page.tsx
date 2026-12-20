"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatDate, formatPaise, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ActionButton } from "@/components/dashboard/action-button";
import { DetailSheet, Field, Section } from "@/components/dashboard/detail-sheet";
import { Skeleton } from "@/components/ui/skeleton";

interface ProductRow {
  _id: string;
  name: string;
  slug: string;
  status: string;
  brand?: string;
  minMonthlyPaise: number;
  depositPaise: number;
  updatedAt: string;
  rejectionReason?: string;
  images?: Array<{ url: string }>;
  vendor?: { businessName: string; status: string };
  category?: { name: string };
}

interface ProductDetail extends ProductRow {
  description: string;
  condition: string;
  specifications: Array<{ key: string; value: string }>;
  deliveryChargePaise: number;
  installationAvailable: boolean;
  installationChargePaise: number;
  minTenureMonths: number;
  maxTenureMonths: number;
  subcategory?: { name: string };
  plans: Array<{ _id: string; tenureMonths: number; monthlyRentPaise: number; isActive: boolean }>;
  unitsByStatus: Record<string, number>;
}

const KEYS = [["admin-products"], ["admin-product"], ["admin-dashboard"]];

function ProductActions({ p }: { p: { _id: string; name: string; status: string } }) {
  const base = `/admin/products/${p._id}`;
  return (
    <div className="flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>
      {p.status === "pending_approval" && (
        <>
          <ActionButton label="Reject" size="xs" variant="outline" path={`${base}/reject`} reason="required" confirm={{ title: `Reject "${p.name}"?`, description: "The vendor sees this reason and can fix and resubmit.", confirmLabel: "Reject" }} successMessage="Product rejected" invalidate={KEYS} />
          <ActionButton label="Approve" size="xs" path={`${base}/approve`} successMessage="Product approved and live" invalidate={KEYS} />
        </>
      )}
      {p.status === "approved" && <ActionButton label="Suspend" size="xs" variant="ghost" path={`${base}/suspend`} reason="required" confirm={{ title: `Suspend "${p.name}"?`, description: "It disappears from the marketplace. Existing rentals continue.", confirmLabel: "Suspend" }} successMessage="Product suspended" invalidate={KEYS} />}
      {p.status === "suspended" && <ActionButton label="Reinstate" size="xs" variant="outline" path={`${base}/reinstate`} successMessage="Product reinstated" invalidate={KEYS} />}
    </div>
  );
}

function ProductSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ["admin-product", id], queryFn: () => api.get<ProductDetail>(`/admin/products/${id}`).then((r) => r.data), enabled: Boolean(id) });
  const p = q.data;
  return (
    <DetailSheet open={Boolean(id)} onOpenChange={(o) => !o && onClose()} title={p?.name ?? "Product"} description={p && <span className="flex items-center gap-2"><StatusBadge status={p.status} /> {p.vendor?.businessName}</span>}>
      {!p ? <Skeleton className="h-64" /> : (
        <>
          <ProductActions p={p} />
          {p.rejectionReason && <p className="rounded-lg bg-muted px-3 py-2 text-sm"><span className="font-medium">Reason on record:</span> {p.rejectionReason}</p>}
          {p.images && p.images.length > 0 && (
            <div className="flex gap-2 overflow-x-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.images.map((img) => <img loading="lazy" decoding="async" key={img.url} src={img.url} alt="" className="h-28 w-36 shrink-0 rounded-lg border object-cover" />)}
            </div>
          )}
          <Section title="Listing">
            <dl className="grid gap-2">
              <Field label="Category">{p.category?.name}{p.subcategory ? ` › ${p.subcategory.name}` : ""}</Field>
              <Field label="Brand">{p.brand || "—"}</Field>
              <Field label="Condition">{humanize(p.condition)}</Field>
              <Field label="Tenure">{p.minTenureMonths}–{p.maxTenureMonths} months</Field>
              <Field label="Deposit">{formatPaise(p.depositPaise)} (refundable)</Field>
              <Field label="Delivery">{formatPaise(p.deliveryChargePaise)}</Field>
              <Field label="Installation">{p.installationAvailable ? formatPaise(p.installationChargePaise) : "Not offered"}</Field>
            </dl>
            <p className="text-sm whitespace-pre-line text-muted-foreground">{p.description}</p>
          </Section>
          <Section title="Rental plans">
            <ul className="grid gap-1 text-sm">
              {p.plans.map((pl) => <li key={pl._id} className="flex justify-between rounded-md border px-3 py-1.5"><span>{pl.tenureMonths} months{!pl.isActive && " (off)"}</span><span className="font-medium tabular-nums">{formatPaise(pl.monthlyRentPaise)}/mo</span></li>)}
              {p.plans.length === 0 && <li className="text-muted-foreground">No plans yet.</li>}
            </ul>
          </Section>
          {p.specifications.length > 0 && (
            <Section title="Specifications">
              <dl className="grid gap-2">{p.specifications.map((s) => <Field key={s.key} label={s.key}>{s.value}</Field>)}</dl>
            </Section>
          )}
          <Section title="Inventory">
            <p className="text-sm">{Object.entries(p.unitsByStatus).map(([s, n]) => `${humanize(s)}: ${n}`).join(" · ") || "No units registered"}</p>
          </Section>
        </>
      )}
    </DetailSheet>
  );
}

export default function AdminProductsPage() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Products" description="Review new listings and moderate the catalog. Only approved products from approved vendors are public." />
      <ResourceList<ProductRow>
        queryKey="admin-products"
        endpoint="/admin/products"
        search={{ placeholder: "Search product name" }}
        filters={[{ param: "status", label: "Status", options: ["pending_approval", "approved", "rejected", "suspended", "draft", "archived"].map((value) => ({ value })) }]}
        onRowClick={(r) => setOpen(r._id)}
        columns={[
          {
            key: "name",
            header: "Product",
            cell: (r) => (
              <span className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.images?.[0] && <img loading="lazy" decoding="async" src={r.images[0].url} alt="" className="size-10 shrink-0 rounded-md border object-cover" />}
                <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block text-xs text-muted-foreground">{r.vendor?.businessName}</span></span>
              </span>
            ),
          },
          { key: "category", header: "Category", cell: (r) => r.category?.name, hideBelow: "lg" },
          { key: "price", header: "From", cell: (r) => (r.minMonthlyPaise ? `${formatPaise(r.minMonthlyPaise)}/mo` : "—"), hideBelow: "md" },
          { key: "updated", header: "Updated", cell: (r) => formatDate(r.updatedAt), hideBelow: "lg" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          { key: "actions", header: "", className: "text-right", cell: (r) => <ProductActions p={r} /> },
        ]}
      />
      <ProductSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}
