"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Quote, Star } from "lucide-react";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { GROUP_LABEL, useCity, useIsCustomer, type Category, type PackageCard, type ProductCard as Card } from "@/lib/site";
import { ProductCard, ProductCardSkeleton } from "./product-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

function SectionHead({ title, description, href, cta = "View all" }: { title: string; description?: string; href?: string; cta?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-heading text-2xl font-semibold sm:text-3xl">{title}</h2>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {href && (
        <Button asChild variant="ghost" size="sm"><Link href={href}>{cta} <ArrowRight /></Link></Button>
      )}
    </div>
  );
}

export function CategoryGrid() {
  const q = useQuery({ queryKey: ["categories"], queryFn: () => api.get<Category[]>("/categories").then((r) => r.data), staleTime: 10 * 60_000 });
  const cats = (q.data ?? []).filter((c) => c.productCount > 0 || c.children?.some((x) => x.productCount > 0));
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <SectionHead title="Shop by category" description="Furniture, appliances and home essentials for every room." href="/products" cta="Browse everything" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {!q.data
          ? Array.from({ length: 6 }, (_, i) => <li key={i}><Skeleton className="aspect-square rounded-2xl" /></li>)
          : cats.slice(0, 12).map((c) => (
              <li key={c._id}>
                <Link href={`/products?category=${c.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
                  <span className="block aspect-[4/3] overflow-hidden bg-secondary">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c.image && <img src={c.image.url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />}
                  </span>
                  <span className="p-3">
                    <span className="block text-sm font-medium">{c.name}</span>
                    <span className="block text-xs text-muted-foreground">{GROUP_LABEL[c.group]} · {c.productCount} item{c.productCount === 1 ? "" : "s"}</span>
                  </span>
                </Link>
              </li>
            ))}
      </ul>
    </section>
  );
}

function ProductRow({ title, description, href, query, queryKey, enabled }: { title: string; description?: string; href: string; query: Record<string, string | number | undefined>; queryKey: unknown[]; enabled: boolean }) {
  const q = useQuery({ queryKey, queryFn: () => api.get<{ items: Card[] }>("/products", query).then((r) => r.data.items), enabled });
  if (q.data && q.data.length === 0) return null;
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <SectionHead title={title} description={description} href={href} />
      <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {!q.data ? Array.from({ length: 4 }, (_, i) => <li key={i}><ProductCardSkeleton /></li>) : q.data.map((p) => <li key={p._id} className="grid"><ProductCard p={p} /></li>)}
      </ul>
    </section>
  );
}

export function PopularProducts() {
  const { cityId, ready } = useCity();
  return <ProductRow title="Most rented this month" description="Tried, tested and loved by renters in your city." href="/products?sort=popular" query={{ sort: "popular", limit: 8, city: cityId ?? undefined }} queryKey={["products", "popular", cityId]} enabled={ready} />;
}

export function NewArrivals() {
  const { cityId, ready } = useCity();
  return <ProductRow title="New arrivals" href="/products?sort=newest" query={{ sort: "newest", limit: 4, city: cityId ?? undefined }} queryKey={["products", "newest", cityId]} enabled={ready} />;
}

export function Recommended() {
  const { isCustomer } = useIsCustomer();
  const { cityId, ready } = useCity();
  const q = useQuery({
    queryKey: ["recommendations", cityId],
    queryFn: () => api.get<{ items: Card[]; basis: string }>("/recommendations", { limit: 4, city: cityId ?? undefined }).then((r) => r.data),
    enabled: isCustomer && ready,
  });
  if (!isCustomer || !q.data || q.data.basis !== "personal" || q.data.items.length === 0) return null;
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <SectionHead title="Picked for you" description="Based on what you've saved and viewed." />
      <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {q.data.items.map((p) => <li key={p._id} className="grid"><ProductCard p={p} /></li>)}
      </ul>
    </section>
  );
}

/** `priority`: the tile is in the first row, so its photo loads eagerly. */
export function PackageTile({ p, priority = false }: { p: PackageCard; priority?: boolean }) {
  return (
    <Link href={`/packages/${p.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
      <span className="relative block aspect-[16/10] overflow-hidden bg-secondary">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.images[0] && <img src={p.images[0].url} alt="" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />}
        {p.bundleDiscountBps > 0 && <span className="absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">Save {p.bundleDiscountBps / 100}%</span>}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-4">
        <span className="text-xs text-muted-foreground">{p.kind === "room" ? "Room package" : "Move-in package"} · {p.itemCount} items</span>
        <span className="font-medium">{p.name}</span>
        {p.description && <span className="line-clamp-2 text-sm text-muted-foreground">{p.description}</span>}
        <span className="mt-auto pt-2 text-sm">
          {p.fromMonthlyPaise ? <>from <span className="font-heading text-lg font-semibold">{formatPaise(p.fromMonthlyPaise)}</span><span className="text-muted-foreground">/mo</span></> : <span className="text-muted-foreground">Currently unavailable</span>}
        </span>
      </span>
    </Link>
  );
}

export function PackagesStrip() {
  const { cityId, ready } = useCity();
  const q = useQuery({ queryKey: ["packages", "home", cityId], queryFn: () => api.get<PackageCard[]>("/packages", { city: cityId ?? undefined }).then((r) => r.data), enabled: ready });
  if (q.data && q.data.length === 0) return null;
  return (
    <section className="bg-secondary/60 py-12">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
        <SectionHead title="Furnish a whole room at once" description="Bundles priced lower than renting each item on its own." href="/packages" cta="All packages" />
        <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
          {!q.data ? Array.from({ length: 4 }, (_, i) => <li key={i}><Skeleton className="aspect-[4/3] rounded-2xl" /></li>) : q.data.slice(0, 4).map((p) => <li key={p._id} className="grid"><PackageTile p={p} /></li>)}
        </ul>
      </div>
    </section>
  );
}

interface Block { _id: string; key: string; title: string; body: string; meta?: { rating?: number } }

export function Testimonials() {
  const q = useQuery({ queryKey: ["cms", "testimonial"], queryFn: () => api.get<Block[]>("/content/cms/testimonial").then((r) => r.data), staleTime: 10 * 60_000 });
  if (!q.data?.length) return null;
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <SectionHead title="What renters say" />
      <ul className="grid gap-4 md:grid-cols-3">
        {q.data.slice(0, 3).map((t) => (
          <li key={t._id} className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
            <Quote className="size-6 text-sage" aria-hidden />
            <p className="flex-1 text-sm leading-relaxed">{t.body}</p>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium">{t.title}</span>
              {t.meta?.rating && (
                <span className="flex items-center gap-0.5" aria-label={`${t.meta.rating} out of 5`}>
                  {Array.from({ length: t.meta.rating }, (_, i) => <Star key={i} className="size-3.5 fill-warning text-warning" aria-hidden />)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Faqs() {
  const q = useQuery({ queryKey: ["faqs"], queryFn: () => api.get<Block[]>("/content/cms/faq").then((r) => r.data), staleTime: 10 * 60_000 });
  if (!q.data?.length) return null;
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h2 className="mb-6 text-center font-heading text-2xl font-semibold sm:text-3xl">Questions, answered</h2>
      <div className="divide-y rounded-2xl border bg-card px-5">
        {q.data.map((f) => (
          <details key={f._id} className="group py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium marker:hidden">
              {f.title}
              <span className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>+</span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
