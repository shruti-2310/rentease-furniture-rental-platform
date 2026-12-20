"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BadgeCheck, CalendarDays, Check, Loader2, MapPin, Minus, Plus, ShieldCheck, Store, Truck, Wrench } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CONDITION_LABEL, GROUP_LABEL, tenureLabel, useAddToCart, useCity, useIsCustomer, type ProductCard as Card, type ProductDetail as Detail } from "@/lib/site";
import { ProductCard, Rating, WishlistButton } from "./product-card";
import { FormDialog, type FieldDef } from "@/components/dashboard/form-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface QuoteRow {
  tenureMonths: number;
  monthlyRentPaise: number;
  totalRentPaise: number;
  depositPaise: number;
  deliveryPaise: number;
  installationPaise: number;
  taxPaise: number;
  taxBps: number;
  payableNowPaise: number;
  monthlyRecurringPaise: number;
  estimatedTotalPaise: number;
  errors: string[];
}
interface Availability { start: string; end: string; requested: number; freeUnits: number; available: boolean; earliestStart: string | null }
interface Day { date: string; available: number; total: number; status: "available" | "reserved" | "maintenance" | "unavailable" }
interface Review { _id: string; rating: number; title?: string; body?: string; isVerified: boolean; createdAt: string; customer?: { name: string } }
interface Reviews { items: Review[]; summary: { average: number; count: number; breakdown: Record<string, number> } }

/* ------------------------------------------------------------------------- */

function Gallery({ p }: { p: Detail }) {
  const [i, setI] = useState(0);
  const img = p.images[i] ?? p.images[0];
  return (
    <div className="grid gap-3">
      <div className="relative overflow-hidden rounded-2xl border bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img && <img src={img.url} alt={img.alt ?? p.name} className="aspect-square w-full object-cover" />}
        <WishlistButton productId={p._id} className="absolute top-3 right-3" />
      </div>
      {p.images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {p.images.map((im, k) => (
            <li key={im.url} className="shrink-0">
              <button type="button" onClick={() => setI(k)} aria-label={`Show photo ${k + 1}`} aria-current={k === i} className={cn("block size-20 overflow-hidden rounded-lg border-2", k === i ? "border-primary" : "border-transparent opacity-75 hover:opacity-100")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={im.url} alt="" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Breakdown({ row, quantity }: { row: QuoteRow; quantity: number }) {
  const lines: Array<[string, number]> = [
    [`First month rent${quantity > 1 ? ` × ${quantity}` : ""}`, row.monthlyRentPaise * quantity],
    ["Delivery", row.deliveryPaise],
    ...(row.installationPaise ? [["Installation", row.installationPaise] as [string, number]] : []),
    [`GST (${row.taxBps / 100}%)`, row.taxPaise],
    ["Refundable deposit", row.depositPaise],
  ];
  return (
    <div className="grid gap-1.5 text-sm">
      {lines.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2"><span className="text-muted-foreground">{k}</span><span>{formatPaise(v)}</span></div>
      ))}
      <div className="mt-1 flex justify-between gap-2 border-t pt-2 font-semibold"><span>Pay today</span><span>{formatPaise(row.payableNowPaise)}</span></div>
      <p className="text-xs text-muted-foreground">Then {formatPaise(row.monthlyRecurringPaise)}/month including GST. The deposit is refunded after return and inspection.</p>
    </div>
  );
}

function PlanComparison({ rows, selected, onPick }: { rows: QuoteRow[]; selected: number; onPick: (t: number) => void }) {
  const base = rows[0]?.monthlyRentPaise ?? 0;
  return (
    <div className="relative overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[520px] text-sm">
        <caption className="sr-only">Plan comparison for one item</caption>
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
          <tr><th className="px-3 py-2 font-medium">Plan</th><th className="px-3 py-2 text-right font-medium">Monthly rent</th><th className="px-3 py-2 text-right font-medium">You save</th><th className="px-3 py-2 text-right font-medium">Rent over the plan</th><th className="px-3 py-2 text-right font-medium">Pay today</th><th className="px-3 py-2"><span className="sr-only">Select</span></th></tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const save = base ? Math.round(((base - r.monthlyRentPaise) / base) * 100) : 0;
            const on = r.tenureMonths === selected;
            return (
              <tr key={r.tenureMonths} className={cn("border-t", on && "bg-primary/5")}>
                <th scope="row" className="px-3 py-2 text-left font-medium">{tenureLabel(r.tenureMonths)}</th>
                <td className="px-3 py-2 text-right">{formatPaise(r.monthlyRentPaise)}</td>
                <td className="px-3 py-2 text-right">{save > 0 ? <span className="font-medium text-success">{save}%</span> : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3 py-2 text-right">{formatPaise(r.totalRentPaise)}</td>
                <td className="px-3 py-2 text-right">{formatPaise(r.payableNowPaise)}</td>
                <td className="px-3 py-2 text-right">{on ? <span className="inline-flex items-center gap-1 text-xs font-medium text-primary"><Check className="size-3.5" aria-hidden />Selected</span> : <Button size="xs" variant="outline" onClick={() => onPick(r.tenureMonths)}>Choose</Button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const STATUS_STYLE: Record<Day["status"], string> = {
  available: "bg-success/15 text-foreground",
  reserved: "bg-warning/20 text-foreground",
  maintenance: "bg-muted text-muted-foreground",
  unavailable: "bg-destructive/10 text-muted-foreground line-through",
};
const STATUS_LABEL: Record<Day["status"], string> = { available: "Available", reserved: "Fully booked", maintenance: "In maintenance", unavailable: "Unavailable" };

function AvailabilityCalendar({ slug }: { slug: string }) {
  const q = useQuery({ queryKey: ["calendar", slug], queryFn: () => api.get<Day[]>(`/products/${slug}/calendar`, { days: 42 }).then((r) => r.data) });
  if (!q.data) return <Skeleton className="h-64" />;
  const days = q.data;
  const lead = days.length ? (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7 : 0; // Monday first
  const used = [...new Set(days.map((d) => d.status))];
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-7 gap-1 text-center text-xs" role="grid" aria-label="Availability for the next six weeks">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} role="columnheader" className="pb-1 font-medium text-muted-foreground">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`pad${i}`} />)}
        {days.map((d) => {
          const dt = new Date(`${d.date}T00:00:00Z`);
          return (
            <div key={d.date} role="gridcell" title={`${formatDate(dt)}: ${STATUS_LABEL[d.status]}${d.total ? `, ${d.available} of ${d.total} free` : ""}`} aria-label={`${formatDate(dt)}: ${STATUS_LABEL[d.status]}, ${d.available} free`} className={cn("grid aspect-square place-items-center rounded-md py-1", STATUS_STYLE[d.status])}>
              <span className="text-sm font-medium">{dt.getUTCDate()}</span>
              <span className="text-[10px] leading-none text-muted-foreground">{d.available} free</span>
            </div>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-3 text-xs">
        {used.map((s) => <li key={s} className="flex items-center gap-1.5"><span className={cn("size-3 rounded-sm", STATUS_STYLE[s])} aria-hidden />{STATUS_LABEL[s]}</li>)}
      </ul>
    </div>
  );
}

const REVIEW_FIELDS: FieldDef[] = [
  { name: "rating", label: "Rating", type: "select", required: true, options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} star${n > 1 ? "s" : ""}` })) },
  { name: "title", label: "Headline", type: "text", full: true },
  { name: "body", label: "Your review", type: "textarea" },
];

function ReviewsSection({ p }: { p: Detail }) {
  const [sort, setSort] = useState("newest");
  const { isCustomer } = useIsCustomer();
  const q = useQuery({ queryKey: ["reviews", p.slug, sort], queryFn: () => api.get<Reviews>(`/reviews/product/${p.slug}`, { sort, limit: 10 }).then((r) => r.data), placeholderData: keepPreviousData });
  const elig = useQuery({ queryKey: ["review-eligibility", p._id], queryFn: () => api.get<{ canReview: boolean; verified: boolean }>(`/reviews/eligibility/${p._id}`).then((r) => r.data), enabled: isCustomer });
  const s = q.data?.summary;
  return (
    <section id="reviews" className="grid gap-6 md:grid-cols-[260px_minmax(0,1fr)]" aria-labelledby="rev-h">
      <div className="grid content-start gap-3">
        <h2 id="rev-h" className="font-heading text-2xl font-semibold">Reviews</h2>
        {s && s.count > 0 ? (
          <>
            <p className="flex items-baseline gap-2"><span className="font-heading text-4xl font-semibold">{s.average.toFixed(1)}</span><span className="text-sm text-muted-foreground">out of 5 · {s.count} review{s.count > 1 ? "s" : ""}</span></p>
            <ul className="grid gap-1 text-xs">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = s.breakdown[n] ?? 0;
                return (
                  <li key={n} className="flex items-center gap-2">
                    <span className="w-10 shrink-0 whitespace-nowrap">{n} star</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-warning" style={{ width: `${(c / s.count) * 100}%` }} /></span>
                    <span className="w-6 text-right text-muted-foreground">{c}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No reviews yet.</p>
        )}
        {elig.data?.canReview && (
          <FormDialog
            title={`Review ${p.name}`}
            description={elig.data.verified ? "You've rented this, so your review gets a Verified rental badge." : "Reviews from people who haven't rented this are checked before they appear."}
            trigger={<Button size="sm" variant="outline" className="w-fit">Write a review</Button>}
            fields={REVIEW_FIELDS}
            initial={{ rating: "5" }}
            path="/reviews"
            transform={(b) => ({ ...b, rating: Number(b.rating), productId: p._id })}
            submitLabel="Publish"
            successMessage={elig.data.verified ? "Thanks! Your review is live." : "Thanks! Your review will appear after a quick check."}
            invalidate={[["reviews", p.slug], ["review-eligibility", p._id]]}
          />
        )}
      </div>
      <div className="grid content-start gap-4">
        {s && s.count > 1 && (
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger size="sm" className="w-44 justify-self-end" aria-label="Sort reviews"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="newest">Newest</SelectItem><SelectItem value="highest">Highest rated</SelectItem><SelectItem value="lowest">Lowest rated</SelectItem></SelectContent>
          </Select>
        )}
        <ul className="grid gap-3">
          {q.data?.items.map((r) => (
            <li key={r._id} className="rounded-xl border bg-card p-4">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <Rating value={r.rating} count={1} className="[&>span:last-child]:hidden" />
                <span className="font-medium">{r.title}</span>
                {r.isVerified && <span className="inline-flex items-center gap-0.5 text-xs text-success"><BadgeCheck className="size-3.5" aria-hidden />Verified rental</span>}
              </p>
              {r.body && <p className="mt-2 text-sm leading-relaxed">{r.body}</p>}
              <p className="mt-2 text-xs text-muted-foreground">{r.customer?.name ?? "Customer"} · {formatDate(r.createdAt)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Similar({ slug }: { slug: string }) {
  const q = useQuery({ queryKey: ["similar", slug], queryFn: () => api.get<Card[]>(`/products/${slug}/similar`).then((r) => r.data) });
  if (!q.data?.length) return null;
  return (
    <section aria-labelledby="sim-h">
      <h2 id="sim-h" className="mb-4 font-heading text-2xl font-semibold">You may also like</h2>
      <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {q.data.slice(0, 4).map((p) => <li key={p._id} className="grid"><ProductCard p={p} /></li>)}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------------- */

/** `initial`: the product as the server rendered it (the page then needs no client fetch to paint). */
export function ProductDetailView({ slug, initial }: { slug: string; initial?: Detail | null }) {
  const q = useQuery({
    queryKey: ["product", slug],
    queryFn: () => api.get<Detail>(`/products/${slug}`).then((r) => r.data),
    initialData: initial ?? undefined,
    retry: (n, e) => !(e instanceof ApiClientError && e.status === 404) && n < 2,
  });
  const p = q.data;
  const { cityId, city, ready } = useCity();
  const [tenurePick, setTenure] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [installation, setInstallation] = useState(false);
  const cart = useAddToCart();

  const tenure = tenurePick ?? p?.plans.find((x) => x.tenureMonths === 12)?.tenureMonths ?? p?.plans[0]?.tenureMonths ?? null;
  const serves = !p || !cityId || p.cities.some((c) => c._id === cityId);

  const quoteAll = useQuery({
    queryKey: ["quote-all", p?._id, cityId],
    queryFn: () => api.post<QuoteRow[]>("/pricing/quote", { productId: p!._id, cityId: cityId ?? undefined }).then((r) => r.data),
    enabled: !!p && ready,
  });
  const quote = useQuery({
    queryKey: ["quote", p?._id, tenure, quantity, installation, cityId],
    queryFn: () => api.post<QuoteRow[] | QuoteRow>("/pricing/quote", { productId: p!._id, tenureMonths: tenure, quantity, installation, cityId: cityId ?? undefined }).then((r) => (Array.isArray(r.data) ? r.data[0] : r.data)),
    enabled: !!p && !!tenure && ready,
    placeholderData: keepPreviousData,
  });
  const avail = useQuery({
    queryKey: ["availability", slug, tenure, quantity],
    queryFn: () => api.get<Availability>(`/products/${slug}/availability`, { tenure: tenure ?? undefined, quantity }).then((r) => r.data),
    enabled: !!p && !!tenure,
    placeholderData: keepPreviousData,
  });

  if (q.isError) {
    const notFound = q.error instanceof ApiClientError && q.error.status === 404;
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-3 px-4 py-24 text-center">
        <h1 className="font-heading text-2xl font-semibold">{notFound ? "This product isn't available" : "Couldn't load this product"}</h1>
        <p className="text-muted-foreground">{notFound ? "It may have been removed or is no longer offered." : "Please try again in a moment."}</p>
        <Button asChild><Link href="/products">Browse products</Link></Button>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-2">
        <Skeleton className="aspect-square rounded-2xl" />
        <div className="grid content-start gap-4"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-40" /><Skeleton className="h-12" /></div>
      </div>
    );
  }

  const out = p.availability === "out_of_stock";
  const canAdd = !!tenure && !out && serves && avail.data?.available !== false;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-8 sm:px-6 [&>*]:min-w-0">
      <title>{`Rent ${p.name} · RentEase`}</title>
      <div>
        <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">Home</Link> <span aria-hidden>/</span>{" "}
          <Link href={`/products?group=${p.category.group}`} className="hover:text-foreground">{GROUP_LABEL[p.category.group]}</Link> <span aria-hidden>/</span>{" "}
          <Link href={`/products?category=${p.category.slug}`} className="hover:text-foreground">{p.category.name}</Link>
        </nav>
        <div className="grid gap-8 lg:grid-cols-2 [&>*]:min-w-0">
          <Gallery p={p} />
          <div className="grid content-start gap-5">
            <div>
              <p className="text-sm text-muted-foreground">{[p.brand, p.condition && CONDITION_LABEL[p.condition]].filter(Boolean).join(" · ")}</p>
              <h1 className="mt-1 font-heading text-3xl leading-tight font-semibold">{p.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <a href="#reviews"><Rating value={p.ratingAvg} count={p.ratingCount} /></a>
                <Link href={`/vendors/${p.vendor.slug}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"><Store className="size-3.5" aria-hidden />by {p.vendor.businessName}</Link>
              </div>
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium">Rental plan</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {p.plans.map((pl) => (
                  <button key={pl._id} type="button" aria-pressed={pl.tenureMonths === tenure} onClick={() => setTenure(pl.tenureMonths)} className={cn("relative rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary", pl.tenureMonths === tenure && "border-primary ring-1 ring-primary")}>
                    <span className="block text-xs text-muted-foreground">{tenureLabel(pl.tenureMonths)}</span>
                    <span className="font-heading text-lg font-semibold">{formatPaise(pl.monthlyRentPaise)}</span><span className="text-xs text-muted-foreground">/mo</span>
                    {pl.discountBps > 0 && <span className="absolute top-2 right-2 text-[11px] font-semibold text-success">−{Math.round(pl.discountBps / 100)}%</span>}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center gap-6">
              <div>
                <span id="qty-l" className="mb-1 block text-sm font-medium">Quantity</span>
                <div className="flex items-center rounded-lg border" role="group" aria-labelledby="qty-l">
                  <Button size="icon" variant="ghost" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity((n) => n - 1)}><Minus /></Button>
                  <span className="w-8 text-center text-sm font-medium" aria-live="polite">{quantity}</span>
                  <Button size="icon" variant="ghost" aria-label="Increase quantity" disabled={quantity >= Math.min(10, p.availableUnits ?? 10)} onClick={() => setQuantity((n) => n + 1)}><Plus /></Button>
                </div>
              </div>
              {p.installationAvailable && (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={installation} onCheckedChange={(c) => setInstallation(c === true)} />
                  Add installation ({formatPaise(p.installationChargePaise)})
                </label>
              )}
            </div>

            <div className="rounded-2xl border bg-card p-4">
              {quote.data ? <Breakdown row={quote.data} quantity={quantity} /> : <Skeleton className="h-40" />}
            </div>

            <div aria-live="polite" className="text-sm">
              {!serves ? (
                <p className="flex items-center gap-2 text-destructive"><MapPin className="size-4" aria-hidden />Not delivered in {city?.name}. Available in {p.cities.map((c) => c.name).join(", ")}.</p>
              ) : out ? (
                <p className="text-destructive">Out of stock right now.</p>
              ) : avail.data ? (
                avail.data.available ? (
                  <p className="flex items-center gap-2 text-success"><CalendarDays className="size-4" aria-hidden />Available from {formatDate(avail.data.start)}{city && ` in ${city.name}`}</p>
                ) : (
                  <p className="text-warning">Only {avail.data.freeUnits} free for this plan{avail.data.earliestStart ? `; earliest start ${formatDate(avail.data.earliestStart)}` : ""}.</p>
                )
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="lg" className="flex-1 sm:flex-none" disabled={!canAdd || cart.isPending} onClick={() => tenure && cart.add({ productId: p._id, tenureMonths: tenure, quantity, installation })}>
                {cart.isPending && <Loader2 className="animate-spin" />}Add to cart
              </Button>
              <Button size="lg" variant="outline" asChild><Link href="/cart">Go to cart</Link></Button>
            </div>

            <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-3">
              <li className="flex items-center gap-2"><Truck className="size-4 text-primary" aria-hidden />Delivery {formatPaise(p.deliveryChargePaise)}</li>
              <li className="flex items-center gap-2"><Wrench className="size-4 text-primary" aria-hidden />Free maintenance</li>
              <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" aria-hidden />Refundable deposit</li>
            </ul>
          </div>
        </div>
      </div>

      <Tabs defaultValue="plans">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="plans">Compare plans</TabsTrigger>
          <TabsTrigger value="availability">Availability</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="policies">Policies</TabsTrigger>
        </TabsList>
        <TabsContent value="plans" className="pt-4">
          {quoteAll.data ? <PlanComparison rows={quoteAll.data} selected={tenure ?? 0} onPick={setTenure} /> : <Skeleton className="h-48" />}
          <p className="mt-2 text-xs text-muted-foreground">For one item{city && `, delivered in ${city.name}`}. Pay today includes the first month, delivery, GST and the refundable deposit.</p>
        </TabsContent>
        <TabsContent value="availability" className="max-w-xl pt-4">
          <AvailabilityCalendar slug={p.slug} />
        </TabsContent>
        <TabsContent value="details" className="grid gap-6 pt-4 md:grid-cols-2">
          <div className="grid content-start gap-3">
            <h3 className="font-semibold">About this product</h3>
            <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{p.description}</p>
            <p className="text-sm"><span className="text-muted-foreground">Delivered in:</span> {p.cities.map((c) => c.name).join(", ")}</p>
          </div>
          {p.specifications.length > 0 && (
            <div>
              <h3 className="mb-3 font-semibold">Specifications</h3>
              <dl className="divide-y rounded-xl border text-sm">
                {p.specifications.map((s) => (
                  <div key={s.key} className="grid grid-cols-2 gap-2 px-3 py-2"><dt className="text-muted-foreground">{s.key}</dt><dd>{s.value}</dd></div>
                ))}
              </dl>
            </div>
          )}
        </TabsContent>
        <TabsContent value="policies" className="grid gap-4 pt-4 text-sm md:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-1 font-semibold">Plan length</h3>
            <p className="text-muted-foreground">From {tenureLabel(p.minTenureMonths)} up to {tenureLabel(p.maxTenureMonths)}.</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-1 font-semibold">Extending</h3>
            <p className="text-muted-foreground">{p.extensionPolicy?.allowed ? `Extend by up to ${p.extensionPolicy.maxExtensionMonths ?? 12} months from your dashboard.` : "This product can't be extended."}</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-1 font-semibold">Returning early</h3>
            <p className="text-muted-foreground">
              {p.earlyReturnPolicy?.allowed
                ? `Allowed after ${p.earlyReturnPolicy.minMonthsBeforeReturn ?? 1} month(s) with ${p.earlyReturnPolicy.noticeDays ?? 7} days' notice. An early-return fee of ${(p.earlyReturnPolicy.feeBps ?? 0) / 100}% of one month's rent applies.`
                : "Early return isn't offered for this product."}
            </p>
          </div>
        </TabsContent>
      </Tabs>

      <ReviewsSection p={p} />
      <Similar slug={p.slug} />
    </div>
  );
}
