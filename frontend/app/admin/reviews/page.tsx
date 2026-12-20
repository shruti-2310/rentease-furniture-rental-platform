"use client";

import { BadgeCheck, Star } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ActionButton } from "@/components/dashboard/action-button";
import { formatDate } from "@/lib/format";

interface ReviewRow {
  _id: string;
  rating: number;
  title?: string;
  body?: string;
  status: string;
  isVerified: boolean;
  createdAt: string;
  moderationNote?: string;
  product?: { name: string };
  customer?: { name: string; email: string };
}

const KEYS = [["admin-reviews"]];

export default function AdminReviewsPage() {
  return (
    <>
      <PageHeader title="Reviews" description="Verified-rental reviews publish immediately; others wait here for moderation." />
      <ResourceList<ReviewRow>
        queryKey="admin-reviews"
        endpoint="/admin/reviews"
        filters={[{ param: "status", label: "Status", options: [{ value: "pending" }, { value: "published" }, { value: "hidden" }] }]}
        columns={[
          {
            key: "review",
            header: "Review",
            cell: (r) => (
              <span className="block max-w-xl">
                <span className="flex items-center gap-1 text-sm font-medium">
                  <span className="flex items-center gap-0.5 text-warning" aria-label={`${r.rating} out of 5`}>{r.rating}<Star className="size-3.5 fill-current" aria-hidden /></span>
                  {r.title}
                  {r.isVerified && <BadgeCheck className="size-4 text-success" aria-label="Verified rental" />}
                </span>
                <span className="line-clamp-2 text-sm text-muted-foreground">{r.body}</span>
                <span className="text-xs text-muted-foreground">{r.product?.name} · {r.customer?.name} · {formatDate(r.createdAt)}</span>
              </span>
            ),
          },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) => (
              <div className="flex justify-end gap-2">
                {r.status !== "published" && <ActionButton label="Publish" size="xs" path={`/admin/reviews/${r._id}/publish`} successMessage="Review published" invalidate={KEYS} />}
                {r.status !== "hidden" && <ActionButton label="Hide" size="xs" variant="outline" path={`/admin/reviews/${r._id}/hide`} reason="optional" reasonLabel="Moderation note" confirm={{ title: "Hide this review?", description: "It disappears from the product page and stops counting towards ratings.", confirmLabel: "Hide" }} body={{}} successMessage="Review hidden" invalidate={KEYS} />}
              </div>
            ),
          },
        ]}
      />
    </>
  );
}
