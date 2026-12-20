"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Heart, Loader2, Star } from "lucide-react";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CONDITION_LABEL, tenureLabel, useAddToCart, useWishlist, type ProductCard as Card, type ProductDetail } from "@/lib/site";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function Rating({ value, count, className }: { value: number; count: number; className?: string }) {
  if (!count) return <span className={cn("text-xs text-muted-foreground", className)}>No reviews yet</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", className)}>
      <Star className="size-3.5 fill-warning text-warning" aria-hidden />
      <span className="font-medium">{value.toFixed(1)}</span>
      <span className="text-muted-foreground">({count} review{count > 1 ? "s" : ""})</span>
    </span>
  );
}

export function WishlistButton({ productId, className }: { productId: string; className?: string }) {
  const w = useWishlist();
  const saved = w.has(productId);
  return (
    <Button
      type="button"
      size="icon"
      variant="secondary"
      className={cn("rounded-full bg-card/90 shadow-sm backdrop-blur hover:bg-card", className)}
      aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
      aria-pressed={saved}
      onClick={(e) => {
        e.preventDefault();
        w.toggle(productId);
      }}
    >
      <Heart className={cn("size-4", saved && "fill-destructive text-destructive")} />
    </Button>
  );
}

/** `priority`: the card is in the first row, so its photo is the page's largest paint; load it eagerly. */
export function ProductCard({ p, priority = false }: { p: Card; priority?: boolean }) {
  const [quick, setQuick] = useState(false);
  const out = p.availability === "out_of_stock";
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
      <Link href={`/products/${p.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-muted">
        {p.images[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.images[0].url} alt={p.images[0].alt ?? p.name} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        )}
        {out && <span className="absolute bottom-2 left-2 rounded-full bg-foreground/80 px-2 py-0.5 text-xs font-medium text-background">Out of stock</span>}
      </Link>
      <WishlistButton productId={p._id} className="absolute top-2 right-2" />
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <p className="text-xs text-muted-foreground">{[p.brand, p.condition && CONDITION_LABEL[p.condition]].filter(Boolean).join(" · ")}</p>
        <h3 className="line-clamp-2 font-medium leading-snug">
          <Link href={`/products/${p.slug}`} className="hover:underline">{p.name}</Link>
        </h3>
        <Rating value={p.ratingAvg} count={p.ratingCount} />
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <p className="text-sm">
            <span className="block text-xs text-muted-foreground">from</span>
            <span className="font-heading text-lg font-semibold">{formatPaise(p.minMonthlyPaise)}</span>
            <span className="text-muted-foreground">/mo</span>
          </p>
          <Button size="sm" variant="outline" onClick={() => setQuick(true)} aria-label={`Quick view ${p.name}`}><Eye /> Quick view</Button>
        </div>
      </div>
      {quick && <QuickView slug={p.slug} open={quick} onOpenChange={setQuick} />}
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="grid gap-2 p-4">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="mt-3 h-6 w-1/3" />
      </div>
    </div>
  );
}

/** Lightweight preview: photo, plans and add to cart without leaving the list. */
function QuickView({ slug, open, onOpenChange }: { slug: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ["product", slug], queryFn: () => api.get<ProductDetail>(`/products/${slug}`).then((r) => r.data) });
  const [tenure, setTenure] = useState<number | null>(null);
  const cart = useAddToCart();
  const p = q.data;
  const plan = p?.plans.find((x) => x.tenureMonths === tenure) ?? p?.plans[p.plans.length - 1];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        {!p ? (
          <div className="grid gap-3 py-6"><DialogTitle className="sr-only">Loading product</DialogTitle><Skeleton className="h-48" /><Skeleton className="h-6 w-2/3" /></div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src={p.images[0]?.url} alt={p.images[0]?.alt ?? p.name} className="aspect-square w-full rounded-xl border object-cover" />
            <div className="grid content-start gap-4">
              <DialogHeader className="text-left">
                <DialogTitle className="font-heading text-xl">{p.name}</DialogTitle>
                <DialogDescription>{p.brand} · by {p.vendor.businessName}</DialogDescription>
              </DialogHeader>
              <Rating value={p.ratingAvg} count={p.ratingCount} />
              <fieldset className="grid gap-2">
                <legend className="mb-2 text-sm font-medium">Choose a plan</legend>
                <div className="grid grid-cols-2 gap-2">
                  {p.plans.map((pl) => (
                    <button
                      key={pl._id}
                      type="button"
                      aria-pressed={plan?._id === pl._id}
                      onClick={() => setTenure(pl.tenureMonths)}
                      className={cn("rounded-lg border p-2 text-left text-sm transition-colors hover:border-primary", plan?._id === pl._id && "border-primary bg-primary/5 ring-1 ring-primary")}
                    >
                      <span className="block text-xs text-muted-foreground">{tenureLabel(pl.tenureMonths)}</span>
                      <span className="font-semibold">{formatPaise(pl.monthlyRentPaise)}</span>/mo
                    </button>
                  ))}
                </div>
              </fieldset>
              <p className="text-sm text-muted-foreground">Refundable deposit {formatPaise(p.depositPaise)}</p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={!plan || p.availability === "out_of_stock" || cart.isPending} onClick={() => plan && cart.add({ productId: p._id, tenureMonths: plan.tenureMonths })}>
                  {cart.isPending && <Loader2 className="animate-spin" />}
                  {p.availability === "out_of_stock" ? "Out of stock" : "Add to cart"}
                </Button>
                <Button asChild variant="outline"><Link href={`/products/${p.slug}`}>Full details</Link></Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
