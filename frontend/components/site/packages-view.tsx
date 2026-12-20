"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, PackageOpen } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AUDIENCE_LABEL, CART_KEY, tenureLabel, useCity, useIsCustomer, useSignInRedirect, type Img, type PackageCard } from "@/lib/site";
import { PackageTile } from "./home-sections";
import { packageKey, packagesKey, type ServerSeed } from "@/lib/catalog-query";
import { ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const KINDS = [{ v: "", l: "All packages" }, { v: "room", l: "Room packages" }, { v: "move_in", l: "Move-in packages" }];

/** `initial`: the list as the server rendered it, shown until the client knows the city. */
export function PackagesList({ initial }: { initial?: ServerSeed<PackageCard[]> | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kind = params.get("kind") ?? "";
  const audience = params.get("audience") ?? "";
  const { cityId, city, ready } = useCity();
  const q = useQuery({
    queryKey: ["packages", kind, audience, cityId],
    queryFn: () => api.get<PackageCard[]>("/packages", { kind: kind || undefined, audience: audience || undefined, city: cityId ?? undefined }).then((r) => r.data),
    initialData: initial?.key === packagesKey(kind, audience, cityId) ? initial.data : undefined,
    enabled: ready,
  });
  const list = ready ? q.data : (q.data ?? initial?.data);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params.toString());
    if (v) n.set(k, v);
    else n.delete(k);
    router.push(n.size ? `${pathname}?${n}` : pathname, { scroll: false });
  };
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold">Room and move-in packages</h1>
      <p className="mt-1 max-w-2xl text-muted-foreground">Everything a room needs in one order, at a lower monthly rent than renting each item separately{city ? `. Showing packages delivered in ${city.name}.` : "."}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Button key={k.v || "all"} size="sm" className="rounded-full" variant={kind === k.v ? "default" : "outline"} aria-pressed={kind === k.v} onClick={() => set("kind", k.v)}>{k.l}</Button>
        ))}
        <span className="mx-1 w-px self-stretch bg-border" aria-hidden />
        {Object.entries(AUDIENCE_LABEL).map(([v, l]) => (
          <Button key={v} size="sm" className="rounded-full" variant={audience === v ? "secondary" : "ghost"} aria-pressed={audience === v} onClick={() => set("audience", audience === v ? "" : v)}>{l}</Button>
        ))}
      </div>
      <div className="mt-6">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : !list ? (
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <li key={i}><Skeleton className="aspect-[4/3] rounded-2xl" /></li>)}</ul>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border bg-card px-6 py-16 text-center">
            <PackageOpen className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-medium">No packages match</p>
            <p className="text-sm text-muted-foreground">Try another filter, or build your own set from the catalog.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
            {list.map((p, i) => <li key={p._id} className="grid"><PackageTile p={p} priority={i < 3} /></li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

export interface PackageDetail {
  _id: string;
  name: string;
  slug: string;
  kind: string;
  audience: string | null;
  description?: string;
  images: Img[];
  bundleDiscountBps: number;
  items: Array<{ quantity: number; product: { _id: string; name: string; slug: string; brand?: string; images: Img[]; depositPaise: number } }>;
  options: Array<{ tenureMonths: number; listMonthlyPaise: number; monthlyRentPaise: number; bundleSavingsPaise: number; depositPaise: number; payableNowPaise: number; errors: string[] }>;
}

export function PackageDetailView({ slug, initial }: { slug: string; initial?: ServerSeed<PackageDetail> | null }) {
  const { cityId, city, ready } = useCity();
  const { me, isCustomer } = useIsCustomer();
  const signIn = useSignInRedirect();
  const qc = useQueryClient();
  const router = useRouter();
  const q = useQuery({
    queryKey: ["package", slug, cityId],
    queryFn: () => api.get<PackageDetail>(`/packages/${slug}`, { city: cityId ?? undefined }).then((r) => r.data),
    initialData: initial?.key === packageKey(slug, cityId) ? initial.data : undefined,
    enabled: ready,
  });
  const [pick, setPick] = useState<number | null>(null);
  const p = ready ? q.data : (q.data ?? initial?.data);
  const option = p?.options.find((o) => o.tenureMonths === pick) ?? p?.options[p.options.length - 1];
  const add = useMutation({
    mutationFn: () => api.post(`/packages/${p!._id}/add-to-cart`, { tenureMonths: option!.tenureMonths }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: CART_KEY });
      toast.success("Package added to cart");
      router.push("/cart");
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : "Could not add the package"),
  });

  if (q.isError) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-3 px-4 py-24 text-center">
        <h1 className="font-heading text-2xl font-semibold">Package not available</h1>
        <Button asChild><Link href="/packages">See all packages</Link></Button>
      </div>
    );
  }
  if (!p) return <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-2"><Skeleton className="aspect-[4/3] rounded-2xl" /><Skeleton className="h-80" /></div>;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-8 sm:px-6">
      <title>{`${p.name} package · RentEase`}</title>
      <div>
        <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">Home</Link> <span aria-hidden>/</span> <Link href="/packages" className="hover:text-foreground">Packages</Link>
        </nav>
        <div className="grid gap-8 lg:grid-cols-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.images[0] ? <img src={p.images[0].url} alt={p.images[0].alt ?? p.name} className="aspect-[4/3] w-full rounded-2xl border object-cover" /> : <div className="aspect-[4/3] rounded-2xl bg-secondary" />}
          <div className="grid content-start gap-5">
            <div>
              <p className="text-sm text-muted-foreground">{p.kind === "room" ? "Room package" : "Move-in package"}{p.audience && ` · For ${AUDIENCE_LABEL[p.audience]?.toLowerCase()}`}</p>
              <h1 className="mt-1 font-heading text-3xl font-semibold">{p.name}</h1>
              {p.description && <p className="mt-2 text-muted-foreground">{p.description}</p>}
            </div>
            {p.options.length === 0 ? (
              <p className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">This package isn&apos;t available{city && ` in ${city.name}`} right now.</p>
            ) : (
              <>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Plan length</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {p.options.map((o) => (
                      <button key={o.tenureMonths} type="button" aria-pressed={o === option} onClick={() => setPick(o.tenureMonths)} className={cn("rounded-xl border bg-card p-3 text-left hover:border-primary", o === option && "border-primary ring-1 ring-primary")}>
                        <span className="block text-xs text-muted-foreground">{tenureLabel(o.tenureMonths)}</span>
                        <span className="font-heading text-lg font-semibold">{formatPaise(o.monthlyRentPaise)}</span><span className="text-xs text-muted-foreground">/mo</span>
                        <span className="block text-xs text-muted-foreground line-through">{formatPaise(o.listMonthlyPaise)}/mo separately</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
                {option && (
                  <div className="grid gap-1.5 rounded-2xl border bg-card p-4 text-sm">
                    <div className="flex justify-between"><span className="text-muted-foreground">Bundle saving</span><span className="font-medium text-success">{formatPaise(option.bundleSavingsPaise)}/month</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Refundable deposit</span><span>{formatPaise(option.depositPaise)}</span></div>
                    <div className="flex justify-between border-t pt-2 font-semibold"><span>Pay today (estimate)</span><span>{formatPaise(option.payableNowPaise)}</span></div>
                    <p className="text-xs text-muted-foreground">Includes the first month, delivery, GST and deposit. Final amounts are confirmed in the cart. The bundle discount applies while every item stays in the cart.</p>
                    {option.errors.length > 0 && <p className="text-xs text-destructive">{option.errors.join(" ")}</p>}
                  </div>
                )}
                <Button
                  size="lg"
                  className="w-fit"
                  disabled={!option || option.errors.length > 0 || add.isPending}
                  onClick={() => {
                    if (!me) return signIn();
                    if (!isCustomer) return toast.info("Renting needs a customer account.");
                    add.mutate();
                  }}
                >
                  {add.isPending && <Loader2 className="animate-spin" />}Add whole package to cart
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
      <section aria-labelledby="inc-h">
        <h2 id="inc-h" className="mb-4 font-heading text-2xl font-semibold">What&apos;s included</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {p.items.map((i) => (
            <li key={i.product._id}>
              <Link href={`/products/${i.product.slug}`} className="flex h-full gap-3 rounded-xl border bg-card p-3 hover:shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.product.images[0] && <img loading="lazy" decoding="async" src={i.product.images[0].url} alt="" className="size-16 shrink-0 rounded-lg border object-cover" />}
                <span className="min-w-0 text-sm">
                  <span className="line-clamp-2 font-medium">{i.product.name}</span>
                  <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Check className="size-3.5 text-success" aria-hidden />Qty {i.quantity}{i.product.brand && ` · ${i.product.brand}`}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
