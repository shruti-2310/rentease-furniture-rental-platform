"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { useMe } from "@/hooks/use-auth";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ActionButton } from "@/components/dashboard/action-button";
import { ProductForm, type ProductInput } from "@/components/dashboard/product-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Plan { tenureMonths: number; monthlyRentPaise: number; isActive: boolean; discountBps: number }
interface Product extends ProductInput {
  _id: string;
  slug: string;
  status: string;
  rejectionReason?: string;
  category: string & { _id?: string };
  subcategory: (string & { _id?: string }) | null;
  plans: Plan[];
}

const TENURES = [3, 6, 9, 12, 18, 24];

function PlansEditor({ p }: { p: Product }) {
  const qc = useQueryClient();
  const allowed = TENURES.filter((t) => t >= p.minTenureMonths && t <= p.maxTenureMonths);
  const [rows, setRows] = useState(() =>
    Object.fromEntries(allowed.map((t) => {
      const pl = p.plans.find((x) => x.tenureMonths === t);
      return [t, { on: Boolean(pl?.isActive), rent: pl ? String(pl.monthlyRentPaise / 100) : "" }];
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      api.put(`/vendor/products/${p._id}/plans`, {
        plans: allowed.filter((t) => rows[t].on).map((t) => ({ tenureMonths: t, monthlyRentPaise: Math.round(Number(rows[t].rent) * 100), isActive: true })),
      }),
    onSuccess: async () => {
      toast.success("Plans saved");
      setError(null);
      await qc.invalidateQueries({ queryKey: ["vendor-product", p._id] });
    },
    onError: (e) => setError(e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong"),
  });
  const shortest = allowed.find((t) => rows[t].on && Number(rows[t].rent) > 0);

  return (
    <section className="grid gap-4 rounded-xl border bg-card p-5">
      <div>
        <h2 className="font-heading text-lg font-semibold">Rental plans</h2>
        <p className="text-sm text-muted-foreground">Monthly rent per tenure ({p.minTenureMonths}–{p.maxTenureMonths} months for this product). Longer tenures usually cost less per month. Customers pay GST on top.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full max-w-xl text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Offer</th><th className="py-2 font-medium">Tenure</th><th className="py-2 font-medium">Monthly rent (₹)</th><th className="py-2 font-medium">Saving vs shortest</th></tr></thead>
          <tbody>
            {allowed.map((t) => {
              const base = shortest ? Number(rows[shortest].rent) : 0;
              const rent = Number(rows[t].rent);
              const saving = rows[t].on && base && rent && rent < base ? Math.round(((base - rent) / base) * 100) : 0;
              return (
                <tr key={t} className="border-b last:border-0">
                  <td className="py-2"><Checkbox aria-label={`Offer ${t} months`} checked={rows[t].on} onCheckedChange={(c) => setRows((r) => ({ ...r, [t]: { ...r[t], on: c === true } }))} /></td>
                  <td className="py-2">{t} months</td>
                  <td className="py-2"><Input aria-label={`Monthly rent for ${t} months`} className="h-8 w-32" type="number" min={1} step="0.01" inputMode="decimal" disabled={!rows[t].on} value={rows[t].rent} onChange={(e) => setRows((r) => ({ ...r, [t]: { ...r[t], rent: e.target.value } }))} /></td>
                  <td className="py-2 text-muted-foreground">{saving ? `${saving}%` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Button className="w-fit" disabled={save.isPending || !allowed.some((t) => rows[t].on)} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="animate-spin" />}Save plans</Button>
    </section>
  );
}

export default function VendorProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["vendor-product", id], queryFn: () => api.get<Product>(`/vendor/products/${id}`).then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;
  if (!p) return <Skeleton className="h-96 rounded-xl" />;
  const keys = [["vendor-product", id], ["vendor-products"]];
  const catId = typeof p.category === "object" ? (p.category as { _id: string })._id : p.category;
  const subId = p.subcategory && typeof p.subcategory === "object" ? (p.subcategory as { _id: string })._id : p.subcategory;
  const approvedVendor = me?.vendor?.status === "approved";

  return (
    <>
      <PageHeader
        title={p.name}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={p.status} />{p.status === "approved" && <Link href={`/products/${p.slug}`} className="text-primary hover:underline">View in marketplace</Link>}</span>}
        actions={
          <>
            {["draft", "rejected"].includes(p.status) && (
              <ActionButton label="Submit for review" path={`/vendor/products/${p._id}/submit`} disabled={!approvedVendor} confirm={{ title: "Submit for review?", description: "An admin checks the listing. You can keep editing price fields while it's live; content changes go back to review." }} successMessage="Submitted for review" invalidate={keys} />
            )}
            {p.status !== "archived" ? (
              <ActionButton label="Archive" variant="outline" path={`/vendor/products/${p._id}/archive`} confirm={{ title: "Archive this product?", description: "It's hidden from customers. Existing rentals continue." }} successMessage="Product archived" invalidate={keys} />
            ) : (
              <ActionButton label="Restore as draft" variant="outline" path={`/vendor/products/${p._id}/restore`} successMessage="Product restored as a draft" invalidate={keys} />
            )}
            {["draft", "rejected"].includes(p.status) && (
              <ActionButton label="Delete" variant="destructive" method="DELETE" path={`/vendor/products/${p._id}`} confirm={{ title: "Delete this product?", description: "Only possible for drafts without stock or orders.", confirmLabel: "Delete" }} successMessage="Product deleted" invalidate={[["vendor-products"]]} onDone={() => router.replace("/vendor/products")} />
            )}
          </>
        }
      />
      {!approvedVendor && ["draft", "rejected"].includes(p.status) && <p className="mb-4 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-sm">You can submit products once your vendor account is approved.</p>}
      {p.rejectionReason && ["rejected", "suspended"].includes(p.status) && <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm"><span className="font-medium">Reviewer note:</span> {p.rejectionReason}</p>}

      <Tabs defaultValue={p.plans.some((x) => x.isActive) ? "details" : "plans"}>
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="plans">Plans{p.plans.some((x) => x.isActive) ? "" : " (needed)"}</TabsTrigger>
          <TabsTrigger value="stock">Stock</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="mt-4">
          <ProductForm
            key={JSON.stringify([p.name, p.images.length, p.status])}
            initial={{ ...p, category: catId, subcategory: subId ?? null }}
            submitLabel="Save changes"
            onSubmit={async (body) => {
              const r = await api.patch<{ resubmittedForReview: boolean }>(`/vendor/products/${p._id}`, body);
              toast.success(r.data.resubmittedForReview ? "Saved. Content changes went back to review." : "Changes saved");
              await qc.invalidateQueries({ queryKey: ["vendor-product", id] });
            }}
          />
        </TabsContent>
        <TabsContent value="plans" className="mt-4"><PlansEditor key={JSON.stringify(p.plans)} p={p} /></TabsContent>
        <TabsContent value="stock" className="mt-4">
          <section className="rounded-xl border bg-card p-5 text-sm">
            <p>Each physical unit you own is tracked separately so the same item is never booked twice.</p>
            <p className="mt-1 text-muted-foreground">Active plans: {p.plans.filter((x) => x.isActive).map((x) => `${x.tenureMonths} mo @ ${formatPaise(x.monthlyRentPaise)}`).join(" · ") || "none"}</p>
            <Button asChild className="mt-3" size="sm"><Link href={`/vendor/inventory?product=${p._id}`}>Manage units</Link></Button>
          </section>
        </TabsContent>
      </Tabs>
    </>
  );
}
