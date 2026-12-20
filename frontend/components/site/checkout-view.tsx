"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, Clock, Loader2, MapPin, Plus, Truck } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatDateTime, formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CART_KEY, tenureLabel, useCart, useIsCustomer, type Totals } from "@/lib/site";
import { SummaryRows } from "./cart-view";
import { ADDRESSES_KEY, formatAddress, useAddressFields, type Address } from "@/components/dashboard/address-fields";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { MockPayButton } from "@/components/dashboard/mock-pay";
import { ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

interface Slot { _id: string; label: string; remaining: number; available: boolean }
interface Slots { date: string; earliest: string; latest: string; slots: Slot[] }
interface PreviewLine { key?: string; name: string; tenureMonths: number; quantity: number; effectiveMonthlyRentPaise: number; payableNowPaise: number; errors: string[]; warnings: string[] }
interface Preview {
  quote: { lines: PreviewLine[]; totals: Totals; coupon: { ok: boolean; code: string; message: string } | null; hasErrors: boolean };
  delivery: { date: string; slot: { label: string } | null; slotAvailable: boolean; city: string; area: string | null };
  canPlaceOrder: boolean;
  payment: { gateway: string; isSimulated: boolean };
}
interface PaymentView { id: string; paymentNumber: string; amountPaise: number; status: string; isSimulated: boolean }
interface Placed { order: { _id: string; orderNumber: string }; payment: PaymentView; holdExpiresAt?: string }

const STEPS = ["Address", "Delivery", "Review", "Payment"] as const;

function msg(e: unknown, fallback: string) {
  if (e instanceof ApiClientError) return (e.details && Object.values(e.details)[0]?.[0]) ?? e.message;
  return fallback;
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" aria-label="Checkout progress">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i === step ? "step" : undefined}>
          <span className={cn("grid size-6 place-items-center rounded-full border text-xs font-semibold", i < step && "border-primary bg-primary text-primary-foreground", i === step && "border-primary text-primary")}>{i < step ? "✓" : i + 1}</span>
          <span className={cn(i === step ? "font-medium" : "text-muted-foreground")}>{s}</span>
          {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-border" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

function AddressStep({ selected, onSelect, onNext }: { selected: string | null; onSelect: (id: string) => void; onNext: () => void }) {
  const q = useQuery({ queryKey: ADDRESSES_KEY, queryFn: () => api.get<Address[]>("/addresses").then((r) => r.data) });
  const fields = useAddressFields();
  const current = selected ?? q.data?.find((a) => a.isDefault)?._id ?? q.data?.[0]?._id ?? null;
  return (
    <section className="grid gap-4" aria-labelledby="addr-h">
      <div className="flex items-center justify-between gap-2">
        <h2 id="addr-h" className="font-heading text-xl font-semibold">Where should we deliver?</h2>
        <FormDialog
          title="New address"
          trigger={<Button size="sm" variant="outline"><Plus /> Add address</Button>}
          fields={fields}
          initial={{ label: "Home" }}
          path="/addresses"
          submitLabel="Save address"
          successMessage="Address saved"
          invalidate={[[...ADDRESSES_KEY]]}
          onDone={(d) => { const id = (d as { _id?: string })?._id; if (id) onSelect(id); }}
        />
      </div>
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-32" /> : q.data.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Add a delivery address to continue.</p>
      ) : (
        <div role="radiogroup" aria-labelledby="addr-h" className="grid gap-3 md:grid-cols-2">
          {q.data.map((a) => (
            <button key={a._id} type="button" role="radio" aria-checked={current === a._id} onClick={() => onSelect(a._id)} className={cn("flex gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary", current === a._id && "border-primary ring-1 ring-primary")}>
              <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span className="text-sm">
                <span className="font-medium">{a.label}</span>{a.isDefault && <span className="ml-2 text-xs text-muted-foreground">Default</span>}
                <span className="mt-1 block">{a.fullName} · {a.phone}</span>
                <span className="block text-muted-foreground">{formatAddress(a)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end">
        <Button disabled={!current} onClick={() => { if (current) { onSelect(current); onNext(); } }}>Continue</Button>
      </div>
    </section>
  );
}

function DeliveryStep({ cityId, date, slotId, onChange, onBack, onNext }: { cityId: string; date: string; slotId: string | null; onChange: (d: string, s: string | null) => void; onBack: () => void; onNext: () => void }) {
  const q = useQuery({ queryKey: ["time-slots", cityId, date], queryFn: () => api.get<Slots>("/time-slots", { city: cityId, date: date || undefined }).then((r) => r.data), placeholderData: keepPreviousData });
  const d = q.data;
  const day = date || d?.date || "";
  return (
    <section className="grid gap-4" aria-labelledby="del-h">
      <h2 id="del-h" className="font-heading text-xl font-semibold">Pick a delivery date and time</h2>
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="del-date">Delivery date</Label>
        <Input id="del-date" type="date" value={day} min={d?.earliest} max={d?.latest} onChange={(e) => onChange(e.target.value, null)} />
        {d && <p className="text-xs text-muted-foreground">Between {formatDate(d.earliest)} and {formatDate(d.latest)}.</p>}
      </div>
      {q.isError ? (
        <p role="alert" className="text-sm text-destructive">{msg(q.error, "Could not load slots for this date")}</p>
      ) : !d ? <Skeleton className="h-20" /> : d.slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">No delivery slots on this day. Please choose another date.</p>
      ) : (
        <div role="radiogroup" aria-label="Time slot" className="grid gap-2 sm:grid-cols-3">
          {d.slots.map((s) => (
            <button key={s._id} type="button" role="radio" aria-checked={slotId === s._id} disabled={!s.available} onClick={() => onChange(day, s._id)} className={cn("rounded-xl border bg-card p-3 text-left text-sm hover:border-primary disabled:cursor-not-allowed disabled:opacity-50", slotId === s._id && "border-primary ring-1 ring-primary")}>
              <span className="flex items-center gap-2 font-medium"><Clock className="size-4 text-primary" aria-hidden />{s.label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{s.available ? `${s.remaining} place${s.remaining === 1 ? "" : "s"} left` : "Full"}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={onBack}>Back</Button>
        <Button disabled={!slotId || !day} onClick={() => { if (!date && day) onChange(day, slotId); onNext(); }}>Continue</Button>
      </div>
    </section>
  );
}

export function CheckoutView() {
  const { me, isLoading, isCustomer } = useIsCustomer();
  const cart = useCart();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);
  const [notes, setNotes] = useState("");
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [paid, setPaid] = useState(false);

  const addresses = useQuery({ queryKey: ADDRESSES_KEY, queryFn: () => api.get<Address[]>("/addresses").then((r) => r.data), enabled: isCustomer });
  const address = addresses.data?.find((a) => a._id === addressId);

  const preview = useQuery({
    queryKey: ["checkout-preview", addressId, date, slotId, cart.data?.totals.payableNowPaise, cart.data?.couponCode],
    queryFn: () => api.post<Preview>("/checkout/preview", { addressId, deliveryDate: date, slotId }).then((r) => r.data),
    enabled: step === 2 && !!addressId && !!date && !!slotId,
  });

  const place = useMutation({
    mutationFn: () => api.post<Placed>("/orders", { addressId, deliveryDate: date, slotId, acceptTerms: true, notes: notes.trim() || undefined }).then((r) => r.data),
    onSuccess: (d) => {
      setPlaced(d);
      setStep(3);
      qc.setQueryData(CART_KEY, undefined);
      qc.invalidateQueries({ queryKey: CART_KEY });
    },
    onError: (e) => {
      toast.error(msg(e, "Could not place the order"));
      qc.invalidateQueries({ queryKey: ["checkout-preview"] });
      qc.invalidateQueries({ queryKey: ["time-slots"] });
    },
  });

  const retry = useMutation({
    mutationFn: () => api.post<{ payment: PaymentView }>(`/orders/${placed!.order._id}/pay`).then((r) => r.data.payment),
    onSuccess: (p) => setPlaced((cur) => (cur ? { ...cur, payment: p } : cur)),
    onError: (e) => toast.error(msg(e, "Could not start a new payment")),
  });

  if (isLoading) return <div className="mx-auto w-full max-w-5xl px-4 py-10"><Skeleton className="h-64" /></div>;
  if (!me || !isCustomer) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-3 px-4 py-24 text-center">
        <h1 className="font-heading text-2xl font-semibold">{me ? "Checkout is for customer accounts" : "Sign in to check out"}</h1>
        {!me && <Button asChild><Link href="/login?next=/checkout">Sign in</Link></Button>}
      </div>
    );
  }

  if (paid && placed) {
    return (
      <div className="mx-auto grid max-w-lg place-items-center gap-4 px-4 py-20 text-center">
        <CheckCircle2 className="size-14 text-success" aria-hidden />
        <h1 className="font-heading text-3xl font-semibold">Order placed!</h1>
        <p className="text-muted-foreground">Order <span className="font-medium text-foreground">{placed.order.orderNumber}</span> is confirmed and paid (simulated payment). The vendor will confirm your items, and we&apos;ll notify you when delivery is scheduled.</p>
        {address && date && <p className="text-sm"><Truck className="mr-1 inline size-4 text-primary" aria-hidden />Delivery on {formatDate(date)} to {address.label}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild><Link href={`/customer/orders/${placed.order._id}`}>Track this order</Link></Button>
          <Button asChild variant="outline"><Link href="/products">Keep browsing</Link></Button>
        </div>
      </div>
    );
  }

  const c = cart.data;
  if (!placed && c && c.lines.length === 0) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-3 px-4 py-24 text-center">
        <h1 className="font-heading text-2xl font-semibold">Your cart is empty</h1>
        <Button asChild><Link href="/products">Browse products</Link></Button>
      </div>
    );
  }

  const totals = placed ? null : (preview.data?.quote.totals ?? c?.totals);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="font-heading text-3xl font-semibold">Checkout</h1>
      <div className="mt-4"><Stepper step={step} /></div>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 rounded-2xl border bg-card p-5">
          {step === 0 && (
            <AddressStep
              selected={addressId}
              onSelect={(id) => {
                if (id !== addressId) setSlotId(null);
                setAddressId(id);
              }}
              onNext={() => setStep(1)}
            />
          )}
          {step === 1 && address?.city && (
            <DeliveryStep cityId={address.city._id} date={date} slotId={slotId} onChange={(d, s) => { setDate(d); setSlotId(s); }} onBack={() => setStep(0)} onNext={() => setStep(2)} />
          )}
          {step === 2 && (
            <section className="grid gap-5" aria-labelledby="rev-h">
              <h2 id="rev-h" className="font-heading text-xl font-semibold">Review your order</h2>
              {preview.isError ? <ErrorState error={preview.error} onRetry={() => preview.refetch()} /> : !preview.data ? <Skeleton className="h-48" /> : (
                <>
                  <div className="grid gap-3 text-sm sm:grid-cols-2">
                    <div className="rounded-xl bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">Delivering to</p>
                      <p className="font-medium">{address?.fullName}</p>
                      <p className="text-muted-foreground">{address && formatAddress(address)}</p>
                    </div>
                    <div className="rounded-xl bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">Delivery</p>
                      <p className="font-medium">{formatDate(preview.data.delivery.date)}</p>
                      <p className="text-muted-foreground">{preview.data.delivery.slot?.label ?? "—"}{!preview.data.delivery.slotAvailable && " (slot is full)"}</p>
                    </div>
                  </div>
                  <ul className="divide-y rounded-xl border text-sm">
                    {preview.data.quote.lines.map((l, i) => (
                      <li key={l.key ?? i} className="grid gap-1 p-3">
                        <div className="flex justify-between gap-2"><span className="font-medium">{l.name}{l.quantity > 1 && ` × ${l.quantity}`}</span><span>{formatPaise(l.payableNowPaise)}</span></div>
                        <span className="text-xs text-muted-foreground">{tenureLabel(l.tenureMonths)} at {formatPaise(l.effectiveMonthlyRentPaise)}/mo</span>
                        {l.errors.map((e) => <span key={e} role="alert" className="flex items-center gap-1 text-xs text-destructive"><CircleAlert className="size-3.5" aria-hidden />{e}</span>)}
                      </li>
                    ))}
                  </ul>
                  {preview.data.quote.coupon && !preview.data.quote.coupon.ok && <p role="alert" className="text-sm text-destructive">Coupon {preview.data.quote.coupon.code}: {preview.data.quote.coupon.message}. Remove it in your cart to continue.</p>}
                  <div className="grid gap-1.5">
                    <Label htmlFor="notes">Delivery notes (optional)</Label>
                    <Textarea id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Gate code, floor, best time to call…" />
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={terms} onCheckedChange={(v) => setTerms(v === true)} className="mt-0.5" />
                    <span>I agree to the rental terms: monthly rent is billed in advance, the deposit is refundable after inspection, and damage beyond normal wear may be deducted.</span>
                  </label>
                  {preview.data.payment.isSimulated && <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs">Payments in this build use a <strong>simulated gateway</strong>. No card is charged.</p>}
                </>
              )}
              <div className="flex justify-between gap-2">
                <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
                <Button size="lg" disabled={!preview.data?.canPlaceOrder || !terms || place.isPending} onClick={() => place.mutate()}>
                  {place.isPending && <Loader2 className="animate-spin" />}Place order and pay
                </Button>
              </div>
            </section>
          )}
          {step === 3 && placed && (
            <section className="grid gap-4" aria-labelledby="pay-h">
              <h2 id="pay-h" className="font-heading text-xl font-semibold">Pay for order {placed.order.orderNumber}</h2>
              <p className="text-sm text-muted-foreground">Your items are reserved{placed.holdExpiresAt ? ` until ${formatDateTime(placed.holdExpiresAt)}` : ""}. Complete payment before then to confirm the order.</p>
              <p className="rounded-xl bg-muted/50 p-4"><span className="block text-xs text-muted-foreground">Amount due</span><span className="font-heading text-3xl font-semibold">{formatPaise(placed.payment.amountPaise, true)}</span></p>
              {placed.payment.status === "failed" ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p role="alert" className="text-sm text-destructive">The payment didn&apos;t go through.</p>
                  <Button disabled={retry.isPending} onClick={() => retry.mutate()}>{retry.isPending && <Loader2 className="animate-spin" />}Try again</Button>
                </div>
              ) : (
                <MockPayButton
                  key={placed.payment.id}
                  size="lg"
                  paymentId={placed.payment.id}
                  amountPaise={placed.payment.amountPaise}
                  label="Pay now"
                  invalidate={[["my-orders"], ["customer-dashboard"]]}
                  onDone={(ok) => (ok ? setPaid(true) : setPlaced((cur) => (cur ? { ...cur, payment: { ...cur.payment, status: "failed" } } : cur)))}
                />
              )}
              <p className="text-xs text-muted-foreground">You can also pay later from <Link href={`/customer/orders/${placed.order._id}`} className="underline">your order page</Link> while the reservation lasts.</p>
            </section>
          )}
        </div>
        <aside className="grid gap-4 rounded-2xl border bg-card p-5 lg:sticky lg:top-20" aria-label="Order summary">
          <h2 className="font-heading text-lg font-semibold">Order summary</h2>
          {placed ? (
            <p className="text-sm text-muted-foreground">Order {placed.order.orderNumber} · {formatPaise(placed.payment.amountPaise)} due now</p>
          ) : totals ? (
            <>
              <ul className="grid gap-1 text-sm">
                {c?.lines.map((l) => <li key={l.key} className="flex justify-between gap-2"><span className="truncate">{l.name}{l.quantity > 1 && ` × ${l.quantity}`}</span><span className="shrink-0 text-muted-foreground">{tenureLabel(l.tenureMonths)}</span></li>)}
              </ul>
              <SummaryRows t={totals} />
              {step < 2 && <p className="text-xs text-muted-foreground">Delivery charges are confirmed for your address at the review step.</p>}
            </>
          ) : <Skeleton className="h-40" />}
          {!placed && <Button asChild variant="ghost" size="sm"><Link href="/cart">Edit cart</Link></Button>}
        </aside>
      </div>
    </div>
  );
}
