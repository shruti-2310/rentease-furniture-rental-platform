"use client";

import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Star } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { FormDialog, type FieldDef } from "@/components/dashboard/form-dialog";
import { ActionButton } from "@/components/dashboard/action-button";
import { Button } from "@/components/ui/button";

interface Review { _id: string; rating: number; title?: string; body?: string; status: string; isVerified: boolean; createdAt: string; product?: { _id: string; name: string; slug: string } }
interface Rental { _id: string; status: string; product?: { _id: string; name: string } }

const FIELDS: FieldDef[] = [
  { name: "rating", label: "Rating", type: "select", required: true, options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${"★".repeat(n)}${"☆".repeat(5 - n)}  (${n})` })) },
  { name: "title", label: "Headline", type: "text", full: true },
  { name: "body", label: "Your review", type: "textarea" },
];
const KEYS = [["my-reviews"]];
const toNum = (b: Record<string, unknown>) => ({ ...b, rating: Number(b.rating) });

export default function MyReviewsPage() {
  const reviews = useQuery({ queryKey: ["my-reviews"], queryFn: () => api.get<Review[]>("/reviews/mine").then((r) => r.data) });
  const rentals = useQuery({ queryKey: ["my-rentals"], queryFn: () => api.get<Rental[]>("/rentals", { limit: 100 }).then((r) => r.data) });
  const reviewed = new Set((reviews.data ?? []).map((r) => r.product?._id));
  const toReview = [...new Map((rentals.data ?? []).filter((r) => r.product && ["active", "extension_requested", "return_requested", "pickup_scheduled", "inspection_pending", "completed"].includes(r.status) && !reviewed.has(r.product._id)).map((r) => [r.product!._id, r.product!])).values()];

  return (
    <div className="grid gap-6">
      <PageHeader title="Reviews" description="Reviews of products you've rented carry a Verified rental badge." />
      {toReview.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-heading text-base font-semibold">Waiting for your review</h2>
          <ul className="divide-y">
            {toReview.map((p) => (
              <li key={p._id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>{p.name}</span>
                <FormDialog title={`Review ${p.name}`} trigger={<Button size="xs">Write a review</Button>} fields={FIELDS} initial={{ rating: "5" }} path="/reviews" transform={(b) => ({ ...toNum(b), productId: p._id })} submitLabel="Publish" successMessage="Thanks! Your review is live." invalidate={KEYS} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className="mb-3 font-heading text-base font-semibold">Your reviews</h2>
        {reviews.isError ? <ErrorState error={reviews.error} onRetry={() => reviews.refetch()} /> : !reviews.data ? <p className="text-sm text-muted-foreground">Loading…</p> : reviews.data.length === 0 ? <div className="rounded-xl border bg-card"><EmptyState icon={Star} title="No reviews yet" /></div> : (
          <ul className="grid gap-3">
            {reviews.data.map((r) => (
              <li key={r._id} className="flex flex-col gap-2 rounded-xl border bg-card p-4 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className="flex items-center gap-0.5 text-warning" aria-label={`${r.rating} out of 5`}>{r.rating}<Star className="size-3.5 fill-current" aria-hidden /></span>
                    {r.title} {r.isVerified && <span className="flex items-center gap-0.5 text-xs font-normal text-success"><BadgeCheck className="size-3.5" aria-hidden />Verified rental</span>}
                    {r.status !== "published" && <StatusBadge status={r.status} label={r.status === "pending" ? "Awaiting moderation" : "Hidden"} />}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{r.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{r.product?.name} · {formatDate(r.createdAt)}</p>
                </div>
                {r.status !== "hidden" && (
                  <div className="flex shrink-0 gap-2">
                    <FormDialog title="Edit review" trigger={<Button size="xs" variant="outline">Edit</Button>} fields={FIELDS} initial={{ rating: String(r.rating), title: r.title ?? "", body: r.body ?? "" }} path={`/reviews/${r._id}`} method="PATCH" transform={toNum} successMessage="Review updated" invalidate={KEYS} />
                    <ActionButton label="Delete" size="xs" variant="ghost" method="DELETE" path={`/reviews/${r._id}`} confirm={{ title: "Delete your review?", confirmLabel: "Delete" }} successMessage="Review deleted" invalidate={KEYS} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
