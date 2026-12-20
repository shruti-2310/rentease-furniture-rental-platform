"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { formatDate, formatDateTime, formatPaise, humanize } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { Field, Section } from "./detail-sheet";

export interface OrderDetailData {
  _id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
  deliveryDate: string;
  deliverySlotLabel?: string;
  cancellationReason?: string;
  coupon?: { code?: string; discountPaise?: number };
  address: { fullName: string; phone: string; line1: string; line2?: string; landmark?: string; areaName?: string; cityName: string; postalCode: string };
  pricing: { rentPaise: number; depositPaise: number; deliveryPaise: number; installationPaise: number; discountPaise: number; taxPaise: number; payableNowPaise: number; contractValuePaise: number; taxBps: number };
  items: Array<{ _id: string; status: string; tenureMonths: number; monthlyRentPaise: number; effectiveMonthlyRentPaise: number; depositPaise: number; rejectionReason?: string; productSnapshot?: { name?: string; image?: string }; vendor?: { businessName: string }; rental?: { _id: string; rentalNumber: string; status: string } | null }>;
  payments: Array<{ _id: string; paymentNumber: string; status: string; amountPaise: number; isSimulated: boolean; failureReason?: string; createdAt: string; purpose: string }>;
  refunds: Array<{ _id: string; amountPaise: number; kind: string; status: string; isSimulated: boolean; note?: string; processedAt?: string }>;
}

export function OrderDetail({ o, actions, rentalHref }: { o: OrderDetailData; actions?: ReactNode; rentalHref: (rentalId: string) => string }) {
  const p = o.pricing;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={o.status} />
        <StatusBadge status={o.paymentStatus} label={`Payment: ${humanize(o.paymentStatus)}`} />
        <span className="text-sm text-muted-foreground">Placed {formatDateTime(o.createdAt)}</span>
        {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
      </div>
      {o.cancellationReason && <p className="rounded-lg bg-muted px-3 py-2 text-sm"><span className="font-medium">Cancelled:</span> {o.cancellationReason}</p>}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="grid content-start gap-6 lg:col-span-3">
          <Section title={`Items (${o.items.length})`}>
            <ul className="divide-y rounded-lg border">
              {o.items.map((it) => (
                <li key={it._id} className="flex gap-3 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {it.productSnapshot?.image && <img loading="lazy" decoding="async" src={it.productSnapshot.image} alt="" className="size-14 shrink-0 rounded-md border object-cover" />}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{it.productSnapshot?.name}</p>
                    <p className="text-muted-foreground">{it.vendor?.businessName} · {it.tenureMonths} months · {formatPaise(it.effectiveMonthlyRentPaise)}/mo{it.effectiveMonthlyRentPaise < it.monthlyRentPaise ? " (bundle price)" : ""} · deposit {formatPaise(it.depositPaise)}</p>
                    {it.rejectionReason && <p className="text-destructive">Declined: {it.rejectionReason}</p>}
                    {it.rental && <Link href={rentalHref(it.rental._id)} className="text-primary hover:underline">Rental {it.rental.rentalNumber} →</Link>}
                  </div>
                  <StatusBadge status={it.status} />
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Payments & refunds">
            <ul className="grid gap-2 text-sm">
              {o.payments.map((pm) => (
                <li key={pm._id} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
                  <span className="font-medium">{pm.paymentNumber}</span>
                  <span className="text-muted-foreground">{formatDateTime(pm.createdAt)}</span>
                  <span className="ml-auto tabular-nums">{formatPaise(pm.amountPaise)}</span>
                  <StatusBadge status={pm.status} />
                  {pm.isSimulated && <span className="w-full text-xs text-muted-foreground">Simulated payment: no real money was charged.</span>}
                  {pm.failureReason && <span className="w-full text-xs text-destructive">{pm.failureReason}</span>}
                </li>
              ))}
              {o.refunds.map((rf) => (
                <li key={rf._id} className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2">
                  <span className="font-medium">Refund · {humanize(rf.kind)}</span>
                  <span className="text-muted-foreground">{formatDateTime(rf.processedAt)}</span>
                  <span className="ml-auto tabular-nums">{formatPaise(rf.amountPaise)}</span>
                  <StatusBadge status={rf.status} />
                  {rf.note && <span className="w-full text-xs text-muted-foreground">{rf.note}{rf.isSimulated ? " (simulated)" : ""}</span>}
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <div className="grid content-start gap-6 lg:col-span-2">
          <Section title="Delivery">
            <dl className="grid gap-2 rounded-lg border p-3">
              <Field label="Date">{formatDate(o.deliveryDate)}{o.deliverySlotLabel ? `, ${o.deliverySlotLabel}` : ""}</Field>
              <Field label="To">{o.address.fullName} · {o.address.phone}</Field>
              <Field label="Address">{[o.address.line1, o.address.line2, o.address.landmark, o.address.areaName, o.address.cityName, o.address.postalCode].filter(Boolean).join(", ")}</Field>
            </dl>
          </Section>
          <Section title="Price breakdown">
            <dl className="grid gap-2 rounded-lg border p-3">
              <Field label="First month's rent">{formatPaise(p.rentPaise)}</Field>
              {p.discountPaise > 0 && <Field label={`Discount${o.coupon?.code ? ` (${o.coupon.code})` : ""}`}>−{formatPaise(p.discountPaise)}</Field>}
              <Field label="Delivery">{formatPaise(p.deliveryPaise)}</Field>
              {p.installationPaise > 0 && <Field label="Installation">{formatPaise(p.installationPaise)}</Field>}
              <Field label={`GST (${p.taxBps / 100}%)`}>{formatPaise(p.taxPaise)}</Field>
              <Field label="Refundable deposit">{formatPaise(p.depositPaise)}</Field>
              <Field label="Paid at checkout"><span className="font-semibold">{formatPaise(p.payableNowPaise)}</span></Field>
              <Field label="Total rent (all months)">{formatPaise(p.contractValuePaise)}</Field>
            </dl>
          </Section>
        </div>
      </div>
    </div>
  );
}
