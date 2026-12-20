"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { Button } from "@/components/ui/button";

interface Item { _id: string; available: boolean; product: { _id: string; name: string; slug: string; minMonthlyPaise: number; depositPaise: number; brand?: string; images?: Array<{ url: string }> } | null }

export default function WishlistPage() {
  const q = useQuery({ queryKey: ["my-wishlist"], queryFn: () => api.get<Item[]>("/wishlist", { limit: 100 }).then((r) => r.data) });
  return (
    <>
      <PageHeader title="Wishlist" description="Products you've saved for later." />
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : q.data.length === 0 ? (
        <div className="rounded-xl border bg-card"><EmptyState icon={Heart} title="Nothing saved yet" description="Tap the heart on any product to save it here." action={<Button asChild size="sm"><Link href="/products">Browse products</Link></Button>} /></div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.filter((i) => i.product).map((i) => (
            <li key={i._id} className="flex flex-col overflow-hidden rounded-xl border bg-card">
              <Link href={`/products/${i.product!.slug}`} className="block aspect-[4/3] bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.product!.images?.[0] && <img loading="lazy" decoding="async" src={i.product!.images[0].url} alt="" className="size-full object-cover" />}
              </Link>
              <div className="grid flex-1 content-start gap-1 p-4">
                <Link href={`/products/${i.product!.slug}`} className="font-medium hover:underline">{i.product!.name}</Link>
                <p className="text-sm">{i.available ? <>From <span className="font-semibold">{formatPaise(i.product!.minMonthlyPaise)}</span>/month</> : <span className="text-muted-foreground">Currently unavailable</span>}</p>
                <p className="text-xs text-muted-foreground">Refundable deposit {formatPaise(i.product!.depositPaise)}</p>
              </div>
              <div className="flex gap-2 border-t p-3">
                <Button asChild size="sm" className="flex-1"><Link href={`/products/${i.product!.slug}`}>View</Link></Button>
                <ActionButton label="Remove" size="sm" variant="outline" method="DELETE" path={`/wishlist/${i.product!._id}`} successMessage="Removed from wishlist" invalidate={[["my-wishlist"], ["wishlist-ids"]]} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
