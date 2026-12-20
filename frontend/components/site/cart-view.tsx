"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Minus, Package, Plus, ShoppingCart, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatPaise } from "@/lib/format";
import { CART_KEY, tenureLabel, useCart, useCity, useIsCustomer, type Cart, type CartLine, type Totals } from "@/lib/site";
import { CitySelect } from "./city-select";
import { ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function msg(e: unknown, fallback: string) {
  if (e instanceof ApiClientError) return (e.details && Object.values(e.details)[0]?.[0]) ?? e.message;
  return fallback;
}

function useCartMutation<V>(fn: (v: V) => Promise<unknown>, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      // Cart endpoints return the re-priced cart; use it directly when present.
      const data = (r as { data?: Cart })?.data;
      if (data && Array.isArray(data.lines)) qc.setQueryData(CART_KEY, data);
      await qc.invalidateQueries({ queryKey: CART_KEY });
      if (success) toast.success(success);
    },
    onError: (e) => toast.error(msg(e, "Could not update your cart")),
  });
}

function Line({ l }: { l: CartLine }) {
  const update = useCartMutation((body: { tenureMonths?: number; quantity?: number }) => api.patch(`/cart/items/${l.key}`, body));
  const remove = useCartMutation(() => api.delete(`/cart/items/${l.key}`), "Removed from cart");
  const busy = update.isPending || remove.isPending;
  return (
    <li className="flex gap-4 py-5">
      <Link href={`/products/${l.slug}`} className="size-24 shrink-0 overflow-hidden rounded-xl border bg-muted sm:size-28">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {l.image && <img loading="lazy" decoding="async" src={l.image} alt="" className="size-full object-cover" />}
      </Link>
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {l.packageName && <p className="mb-0.5 inline-flex items-center gap-1 text-xs font-medium text-primary"><Package className="size-3.5" aria-hidden />{l.packageName}</p>}
            <Link href={`/products/${l.slug}`} className="line-clamp-2 font-medium hover:underline">{l.name}</Link>
            <p className="text-xs text-muted-foreground">{l.brand}</p>
          </div>
          <Button size="icon" variant="ghost" aria-label={`Remove ${l.name}`} disabled={busy} onClick={() => remove.mutate(undefined)}><Trash2 /></Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Select value={String(l.tenureMonths)} disabled={busy || !!l.packageId} onValueChange={(v) => update.mutate({ tenureMonths: Number(v) })}>
            <SelectTrigger size="sm" aria-label="Plan length"><SelectValue /></SelectTrigger>
            <SelectContent>
              {l.availableTenures.map((t) => <SelectItem key={t.tenureMonths} value={String(t.tenureMonths)}>{tenureLabel(t.tenureMonths)} · {formatPaise(t.monthlyRentPaise)}/mo</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex items-center rounded-lg border" role="group" aria-label="Quantity">
            <Button size="icon-sm" variant="ghost" aria-label="Decrease quantity" disabled={busy || l.quantity <= 1} onClick={() => update.mutate({ quantity: l.quantity - 1 })}><Minus /></Button>
            <span className="w-7 text-center text-sm" aria-live="polite">{l.quantity}</span>
            <Button size="icon-sm" variant="ghost" aria-label="Increase quantity" disabled={busy || l.quantity >= 10} onClick={() => update.mutate({ quantity: l.quantity + 1 })}><Plus /></Button>
          </div>
          {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
        </div>
        <p className="text-sm">
          <span className="font-semibold">{formatPaise(l.effectiveMonthlyRentPaise)}</span><span className="text-muted-foreground">/mo each</span>
          {l.bundleDiscountPaise > 0 && <span className="ml-2 text-xs text-muted-foreground line-through">{formatPaise(l.monthlyRentPaise)}</span>}
          <span className="ml-2 text-xs text-muted-foreground">· deposit {formatPaise(l.depositPaise)}{l.installation && " · installation included"}</span>
        </p>
        {l.errors.map((e) => <p key={e} role="alert" className="flex items-center gap-1.5 text-xs text-destructive"><AlertTriangle className="size-3.5" aria-hidden />{e}</p>)}
        {l.warnings.map((w) => <p key={w} className="text-xs text-warning">{w}</p>)}
      </div>
    </li>
  );
}

export function SummaryRows({ t }: { t: Totals }) {
  const rows: Array<[string, number, string?]> = [
    ["First month rent", t.rentPaise],
    ...(t.discountPaise ? [["Coupon discount", -t.discountPaise, "text-success"] as [string, number, string]] : []),
    ["Delivery", t.deliveryPaise],
    ...(t.installationPaise ? [["Installation", t.installationPaise] as [string, number]] : []),
    [`GST (${t.taxBps / 100}%)`, t.taxPaise],
    ["Refundable deposit", t.depositPaise],
  ];
  return (
    <div className="grid gap-2 text-sm">
      {rows.map(([k, v, cls]) => (
        <div key={k} className="flex justify-between gap-2"><span className="text-muted-foreground">{k}</span><span className={cls}>{v < 0 ? `−${formatPaise(-v)}` : formatPaise(v)}</span></div>
      ))}
      <div className="mt-1 flex justify-between gap-2 border-t pt-3 text-base font-semibold"><span>Pay today</span><span>{formatPaise(t.payableNowPaise)}</span></div>
      <p className="text-xs text-muted-foreground">Then {formatPaise(t.monthlyRecurringPaise)}/month including GST. Deposits are refunded after return and inspection.</p>
    </div>
  );
}

function CouponBox({ cart }: { cart: Cart }) {
  const [code, setCode] = useState("");
  const apply = useCartMutation((c: string) => api.post("/cart/coupon", { code: c }), "Coupon applied");
  const remove = useCartMutation(() => api.delete("/cart/coupon"), "Coupon removed");
  const offers = useQuery({ queryKey: ["my-coupons"], queryFn: () => api.get<Array<{ id: string; code: string; description?: string }>>("/coupons").then((r) => r.data), staleTime: 5 * 60_000 });
  if (cart.couponCode) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-sm">
        <span className="flex min-w-0 items-center gap-2"><Tag className="size-4 shrink-0 text-primary" aria-hidden /><span className="font-medium">{cart.couponCode}</span>
          {cart.coupon && <span className={cart.coupon.ok ? "truncate text-xs text-success" : "truncate text-xs text-destructive"}>{cart.coupon.message}</span>}
        </span>
        <Button size="icon-sm" variant="ghost" aria-label="Remove coupon" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}><X /></Button>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) apply.mutate(code.trim().toUpperCase()); }}>
        <Input aria-label="Coupon code" placeholder="Coupon code" value={code} onChange={(e) => setCode(e.target.value)} className="h-9 uppercase placeholder:normal-case" />
        <Button type="submit" variant="outline" disabled={apply.isPending || !code.trim()}>{apply.isPending && <Loader2 className="animate-spin" />}Apply</Button>
      </form>
      {offers.data && offers.data.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {offers.data.slice(0, 4).map((o) => (
            <button key={o.id} type="button" onClick={() => apply.mutate(o.code)} title={o.description} className="rounded-full border border-dashed px-2.5 py-0.5 text-xs font-medium hover:border-primary hover:text-primary">{o.code}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CartView() {
  const { me, isLoading, isCustomer } = useIsCustomer();
  const cart = useCart();
  const { cityId } = useCity();
  const qc = useQueryClient();
  const synced = useRef<string | null>(null);
  const clear = useCartMutation(() => api.delete("/cart"), "Cart emptied");

  // Keep the cart's delivery city in step with the city picked in the header.
  useEffect(() => {
    if (!isCustomer || !cart.data || !cityId || cart.data.city?._id === cityId || synced.current === cityId) return;
    synced.current = cityId;
    api.put("/cart/city", { cityId }).then(() => qc.invalidateQueries({ queryKey: CART_KEY })).catch(() => undefined);
  }, [isCustomer, cart.data, cityId, qc]);

  if (isLoading) return <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6"><Skeleton className="h-64" /></div>;
  if (!me || !isCustomer) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-3 px-4 py-24 text-center">
        <ShoppingCart className="size-10 text-muted-foreground" aria-hidden />
        <h1 className="font-heading text-2xl font-semibold">{me ? "Carts are for customer accounts" : "Sign in to see your cart"}</h1>
        <p className="text-muted-foreground">{me ? "You're signed in as staff or a vendor. Use a customer account to rent." : "Your cart is saved to your account, so it's there on every device."}</p>
        {!me && <div className="flex gap-2"><Button asChild><Link href="/login?next=/cart">Sign in</Link></Button><Button asChild variant="outline"><Link href="/register">Create account</Link></Button></div>}
      </div>
    );
  }

  const c = cart.data;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold">Your cart</h1>
      {cart.isError ? (
        <ErrorState error={cart.error} onRetry={() => cart.refetch()} />
      ) : !c ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
      ) : c.lines.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-16 text-center">
          <ShoppingCart className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">Your cart is empty</p>
          <p className="text-sm text-muted-foreground">Add furniture or appliances, or start with a room package.</p>
          <div className="flex gap-2"><Button asChild><Link href="/products">Browse products</Link></Button><Button asChild variant="outline"><Link href="/packages">See packages</Link></Button></div>
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="min-w-0 rounded-2xl border bg-card px-4 sm:px-5" aria-label="Cart items">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b py-3 text-sm">
              <span className="flex items-center gap-1 text-muted-foreground">Delivering to <CitySelect /></span>
              <Button size="sm" variant="ghost" disabled={clear.isPending} onClick={() => clear.mutate(undefined)}>Empty cart</Button>
            </div>
            <ul className="divide-y">{c.lines.map((l) => <Line key={l.key} l={l} />)}</ul>
          </section>
          <aside className="grid gap-4 rounded-2xl border bg-card p-5 lg:sticky lg:top-20" aria-label="Order summary">
            <h2 className="font-heading text-lg font-semibold">Summary</h2>
            <CouponBox cart={c} />
            <SummaryRows t={c.totals} />
            {c.hasErrors && <p role="alert" className="text-sm text-destructive">Fix the highlighted items to continue.</p>}
            <Button asChild={!c.hasErrors} size="lg" disabled={c.hasErrors}>
              {c.hasErrors ? <span>Proceed to checkout</span> : <Link href="/checkout">Proceed to checkout</Link>}
            </Button>
            <p className="text-xs text-muted-foreground">Earliest delivery {formatDate(c.availabilityFrom)}. You&apos;ll pick a date and slot next.</p>
          </aside>
        </div>
      )}
    </div>
  );
}
