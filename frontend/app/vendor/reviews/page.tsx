"use client";

import { BadgeCheck, Star } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { formatDate } from "@/lib/format";

interface ReviewRow { _id: string; rating: number; title?: string; body?: string; isVerified: boolean; createdAt: string; product?: { name: string }; customer?: { name: string } }

export default function VendorReviewsPage() {
  return (
    <>
      <PageHeader title="Reviews" description="Published customer reviews of your products." />
      <ResourceList<ReviewRow>
        queryKey="vendor-reviews"
        endpoint="/vendor/reviews"
        columns={[
          {
            key: "r",
            header: "Review",
            cell: (r) => (
              <span className="block max-w-2xl">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <span className="flex items-center gap-0.5 text-warning" aria-label={`${r.rating} out of 5`}>{r.rating}<Star className="size-3.5 fill-current" aria-hidden /></span>
                  {r.title}
                  {r.isVerified && <span className="flex items-center gap-0.5 text-xs font-normal text-success"><BadgeCheck className="size-3.5" aria-hidden /> Verified rental</span>}
                </span>
                <span className="text-sm text-muted-foreground">{r.body}</span>
              </span>
            ),
          },
          { key: "p", header: "Product", cell: (r) => <span>{r.product?.name}<span className="block text-xs text-muted-foreground">{r.customer?.name} · {formatDate(r.createdAt)}</span></span>, hideBelow: "md" },
        ]}
        empty={{ title: "No reviews yet" }}
      />
    </>
  );
}
