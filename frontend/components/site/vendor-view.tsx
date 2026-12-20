"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, CalendarDays, MapPin, Store, Wrench } from "lucide-react";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { useCity, type ProductCard as Card } from "@/lib/site";
import { BUSINESS_TYPE_LABEL, SERVICE_LABEL } from "@/lib/vendor";
import { ErrorState } from "@/components/dashboard/states";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductCard, ProductCardSkeleton, Rating } from "./product-card";
import { vendorProductsKey, type ServerSeed } from "@/lib/catalog-query";

export interface PublicVendor {
  businessName: string;
  slug: string;
  description?: string;
  businessType?: string | null;
  servicesOffered?: string[];
  ratingAvg: number;
  ratingCount: number;
  serviceAreas: Array<{ _id: string; name: string }>;
  createdAt: string;
  productCount: number;
}

/** A rental partner's public page: who they are, what they offer, and everything they rent with prices. */
export type VendorProducts = { items: Card[]; meta: { total: number } };

/** `vendor` and `initialProducts` come from the server render, so the page paints before hydration. */
export function VendorPublicView({ slug, vendor, initialProducts }: { slug: string; vendor?: PublicVendor | null; initialProducts?: ServerSeed<VendorProducts> | null }) {
  const { cityId, ready } = useCity();
  const v = useQuery({ queryKey: ["public-vendor", slug], queryFn: () => api.get<PublicVendor>(`/vendors/${slug}`).then((r) => r.data), initialData: vendor ?? undefined });
  const products = useQuery({
    queryKey: ["products", "vendor", slug, cityId],
    queryFn: () => api.get<VendorProducts>("/products", { vendor: slug, city: cityId ?? undefined, sort: "popular", limit: 48 }).then((r) => r.data),
    initialData: initialProducts?.key === vendorProductsKey(slug, cityId) ? initialProducts.data : undefined,
    enabled: ready,
  });
  const productData = ready ? products.data : (products.data ?? initialProducts?.data);

  if (v.isError) return <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6"><ErrorState error={v.error} onRetry={() => v.refetch()} /></div>;
  const d = v.data;
  const prices = productData?.items.map((p) => p.minMonthlyPaise).filter((n): n is number => typeof n === "number" && n > 0) ?? [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      {d && <title>{`${d.businessName} · RentEase`}</title>}
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Home</Link> / <Link href="/products" className="hover:text-foreground">Products</Link> / <span className="text-foreground">{d?.businessName ?? "Rental partner"}</span>
      </nav>

      {!d ? <Skeleton className="h-48 rounded-2xl" /> : (
        <section className="grid gap-6 rounded-2xl border bg-card p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent"><Store className="size-6 text-accent-foreground" aria-hidden /></span>
              <div className="min-w-0">
                <h1 className="font-heading text-2xl leading-tight font-semibold sm:text-3xl">{d.businessName}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><BadgeCheck className="size-4 text-primary" aria-hidden /> Verified partner</span>
                  {d.businessType && <span>{BUSINESS_TYPE_LABEL[d.businessType]}</span>}
                  {d.ratingCount > 0 && <Rating value={d.ratingAvg} count={d.ratingCount} />}
                </p>
              </div>
            </div>
            {d.description && <p className="mt-4 max-w-2xl text-sm leading-relaxed">{d.description}</p>}
            <div className="mt-4">
              <h2 className="mb-2 text-sm font-medium">Services</h2>
              <ul className="flex flex-wrap gap-2 text-sm">
                <li className="rounded-full border px-3 py-1">Delivery & pickup</li>
                {d.servicesOffered?.map((s) => (
                  <li key={s} className="inline-flex items-center gap-1 rounded-full border px-3 py-1"><Wrench className="size-3.5 text-primary" aria-hidden />{SERVICE_LABEL[s] ?? s}</li>
                ))}
              </ul>
            </div>
          </div>
          <dl className="grid content-start gap-3 rounded-xl bg-muted/50 p-4 text-sm">
            <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3.5" aria-hidden /> Delivers in</dt><dd className="font-medium">{d.serviceAreas.map((c) => c.name).join(", ") || "—"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Products</dt><dd className="font-medium">{d.productCount}</dd></div>
            {prices.length > 0 && <div><dt className="text-xs text-muted-foreground">Monthly rent</dt><dd className="font-medium">{Math.min(...prices) === Math.max(...prices) ? `from ${formatPaise(prices[0])}` : `${formatPaise(Math.min(...prices))} – ${formatPaise(Math.max(...prices))}`}</dd></div>}
            <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3.5" aria-hidden /> On RentEase since</dt><dd className="font-medium">{new Date(d.createdAt).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</dd></div>
          </dl>
        </section>
      )}

      <section className="mt-10" aria-labelledby="vp-h">
        <h2 id="vp-h" className="mb-4 font-heading text-xl font-semibold">Rent from {d?.businessName ?? "this partner"}</h2>
        {products.isError ? <ErrorState error={products.error} onRetry={() => products.refetch()} /> : (
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
            {!productData ? Array.from({ length: 4 }, (_, i) => <li key={i}><ProductCardSkeleton /></li>) : productData.items.map((p, i) => <li key={p._id} className="grid"><ProductCard p={p} priority={i < 4} /></li>)}
          </ul>
        )}
        {productData?.items.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No products from this partner in your city yet.</p>}
      </section>
    </div>
  );
}
