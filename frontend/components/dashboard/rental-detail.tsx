"use client";

import type { ReactNode } from "react";
import { formatDate, formatDateTime, formatPaise, humanize } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { Field, Section } from "./detail-sheet";

export interface RentalDetailData {
  _id: string;
  rentalNumber: string;
  status: string;
  startDate: string;
  endDate: string;
  tenureMonths: number;
  extendedMonths?: number;
  monthlyRentPaise: number;
  depositPaise: number;
  depositStatus: string;
  depositRefundedPaise?: number;
  billedMonths?: number;
  settlement?: { earlyReturnFeePaise?: number; lateFeePaise?: number; lateDays?: number; damagePaise?: number; unpaidRentPaise?: number; refundPaise?: number; balanceDuePaise?: number; settledAt?: string };
  product?: { _id: string; name: string; slug: string; images?: Array<{ url: string }> };
  vendor?: { businessName: string; contactPhone?: string };
  unit?: { serialNumber: string; condition: string };
  customer?: { name: string; phone?: string } | string;
  timeline: Array<{ _id: string; type: string; fromStatus?: string; toStatus: string; note?: string; actorRole?: string; createdAt: string }>;
  extensions: Array<{ _id: string; requestedMonths: number; newEndDate: string; additionalRentPaise: number; monthlyRentPaise: number; status: string; decisionNote?: string; createdAt: string }>;
  returns: Array<{ _id: string; type: string; preferredPickupDate: string; earlyReturnFeePaise: number; status: string; reason?: string; decisionNote?: string }>;
  delivery?: { status: string | null; scheduledDate: string; slotLabel?: string; staff?: { name: string; phone?: string }; proofPhotos?: Array<{ url: string }>; customerConfirmation?: { name?: string; at?: string }; failureReason?: string } | null;
  pickup?: { _id: string; status: string; scheduledDate?: string; slotLabel?: string; staff?: { name: string }; inspection?: { conditionGrade?: string; damageFound?: boolean; notes?: string; checklist?: Array<{ item: string; ok: boolean; note?: string }>; at?: string } } | null;
  damageClaims: Array<{ _id: string; claimNumber: string; status: string; claimedPaise: number; approvedPaise: number; description: string; decision?: { note?: string }; deductionAuthorizedBy?: string }>;
  disputes: Array<{ _id: string; disputeNumber: string; status: string; subject: string; resolution?: string }>;
  payments: Array<{ _id: string; paymentNumber: string; purpose: string; status: string; amountPaise: number; dueDate?: string; billingMonth?: number; isSimulated: boolean }>;
  refunds: Array<{ _id: string; kind: string; amountPaise: number; grossPaise: number; deductions: Array<{ reason: string; amountPaise: number }>; status: string; isSimulated: boolean; processedAt?: string }>;
}

/**
 * Everything about one rental. `actions` renders role-specific buttons
 * (customer: extend/return/pay; vendor: decisions; admin: oversight).
 */
export function RentalDetail({ r, actions, hidePeople }: { r: RentalDetailData; actions?: ReactNode; hidePeople?: boolean }) {
  const s = r.settlement;
  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row">
        {r.product?.images?.[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={r.product.images[0].url} alt="" className="h-32 w-full shrink-0 rounded-lg border object-cover sm:w-44" />
        )}
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2"><p className="font-heading text-xl font-semibold">{r.product?.name}</p><StatusBadge status={r.status} /></div>
          <p className="text-sm text-muted-foreground">{r.rentalNumber} · {r.vendor?.businessName}{r.unit ? ` · unit ${r.unit.serialNumber}` : ""}</p>
          <div className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <p><span className="text-muted-foreground">Period:</span> {formatDate(r.startDate)} → {formatDate(r.endDate)}</p>
            <p><span className="text-muted-foreground">Tenure:</span> {r.tenureMonths} months{r.extendedMonths ? ` (incl. ${r.extendedMonths} extended)` : ""}</p>
            <p><span className="text-muted-foreground">Monthly rent:</span> {formatPaise(r.monthlyRentPaise)} + GST</p>
            <p><span className="text-muted-foreground">Security deposit:</span> {formatPaise(r.depositPaise)} · {humanize(r.depositStatus)}</p>
          </div>
          {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="grid gap-6 lg:col-span-3">
          <Section title="Timeline">
            <ol className="relative ml-2 border-l pl-5">
              {r.timeline.map((e) => (
                <li key={e._id} className="relative pb-4 last:pb-0">
                  <span className="absolute top-1.5 -left-[26px] size-2.5 rounded-full border-2 border-card bg-primary" aria-hidden />
                  <p className="text-sm font-medium">{humanize(e.type)}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(e.createdAt)}{e.actorRole ? ` · by ${e.actorRole}` : ""}</p>
                  {e.note && <p className="mt-0.5 text-sm text-muted-foreground">{e.note}</p>}
                </li>
              ))}
            </ol>
          </Section>

          {r.damageClaims.length > 0 && (
            <Section title="Damage claims">
              {r.damageClaims.map((c) => (
                <div key={c._id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{c.claimNumber}</span><StatusBadge status={c.status} /></div>
                  <p className="mt-1 text-muted-foreground">{c.description}</p>
                  <p className="mt-1">Claimed {formatPaise(c.claimedPaise)}{c.approvedPaise ? ` · approved ${formatPaise(c.approvedPaise)}` : ""}{c.deductionAuthorizedBy ? ` · authorised by ${humanize(c.deductionAuthorizedBy)}` : ""}</p>
                  {c.decision?.note && <p className="mt-1 text-muted-foreground">Decision: {c.decision.note}</p>}
                </div>
              ))}
            </Section>
          )}

          <Section title="Payments">
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><th className="px-3 py-2 font-medium">Bill</th><th className="px-3 py-2 font-medium">Due</th><th className="px-3 py-2 text-right font-medium">Amount</th><th className="px-3 py-2 font-medium">Status</th></tr></thead>
                <tbody>
                  {r.payments.length === 0 && <tr><td colSpan={4} className="px-3 py-3 text-muted-foreground">First month was paid at checkout; monthly bills appear here.</td></tr>}
                  {r.payments.map((p) => (
                    <tr key={p._id} className="border-b last:border-0">
                      <td className="px-3 py-2">{p.billingMonth ? `Month ${p.billingMonth}` : humanize(p.purpose)}<span className="block text-xs text-muted-foreground">{p.paymentNumber}</span></td>
                      <td className="px-3 py-2">{formatDate(p.dueDate)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatPaise(p.amountPaise)}{p.isSimulated && <span className="block text-[10px] text-muted-foreground">simulated</span>}</td>
                      <td className="px-3 py-2"><StatusBadge status={p.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>

        <div className="grid content-start gap-6 lg:col-span-2">
          {r.delivery && (
            <Section title="Delivery">
              <dl className="grid gap-2 rounded-lg border p-3">
                <Field label="Status"><StatusBadge status={r.delivery.status ?? "unassigned"} /></Field>
                <Field label="Scheduled">{formatDate(r.delivery.scheduledDate)}{r.delivery.slotLabel ? `, ${r.delivery.slotLabel}` : ""}</Field>
                {r.delivery.staff && <Field label="Staff">{r.delivery.staff.name}</Field>}
                {r.delivery.customerConfirmation?.name && <Field label="Received by">{r.delivery.customerConfirmation.name}, {formatDateTime(r.delivery.customerConfirmation.at)}</Field>}
                {r.delivery.failureReason && <Field label="Failure">{r.delivery.failureReason}</Field>}
              </dl>
            </Section>
          )}
          {r.extensions.length > 0 && (
            <Section title="Extensions">
              {r.extensions.map((x) => (
                <div key={x._id} className="rounded-lg border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><span>+{x.requestedMonths} month(s) → {formatDate(x.newEndDate)}</span><StatusBadge status={x.status} /></div>
                  <p className="mt-1 text-muted-foreground">{formatPaise(x.monthlyRentPaise)}/mo · {formatPaise(x.additionalRentPaise)} extra in total</p>
                  {x.decisionNote && <p className="mt-1 text-muted-foreground">{x.decisionNote}</p>}
                </div>
              ))}
            </Section>
          )}
          {r.returns.length > 0 && (
            <Section title="Returns">
              {r.returns.map((x) => (
                <div key={x._id} className="rounded-lg border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><span>{humanize(x.type)} · pickup {formatDate(x.preferredPickupDate)}</span><StatusBadge status={x.status} /></div>
                  {x.earlyReturnFeePaise > 0 && <p className="mt-1 text-muted-foreground">Early-return fee {formatPaise(x.earlyReturnFeePaise)}</p>}
                  {x.reason && <p className="mt-1 text-muted-foreground">“{x.reason}”</p>}
                </div>
              ))}
            </Section>
          )}
          {r.pickup?.inspection?.at && (
            <Section title="Inspection">
              <div className="rounded-lg border p-3 text-sm">
                <p>Grade: <span className="font-medium">{humanize(r.pickup.inspection.conditionGrade)}</span> · {r.pickup.inspection.damageFound ? "damage found" : "no damage"}</p>
                <ul className="mt-2 grid gap-1">{r.pickup.inspection.checklist?.map((c) => <li key={c.item} className="flex justify-between"><span>{c.item}</span><span className={c.ok ? "text-success" : "text-destructive"}>{c.ok ? "OK" : "Issue"}</span></li>)}</ul>
                {r.pickup.inspection.notes && <p className="mt-2 text-muted-foreground">{r.pickup.inspection.notes}</p>}
              </div>
            </Section>
          )}
          {s?.settledAt && (
            <Section title="Deposit settlement">
              <dl className="grid gap-2 rounded-lg border p-3">
                <Field label="Deposit">{formatPaise(r.depositPaise)}</Field>
                {!!s.earlyReturnFeePaise && <Field label="Early-return fee">−{formatPaise(s.earlyReturnFeePaise)}</Field>}
                {!!s.lateFeePaise && <Field label={`Late fee (${s.lateDays} days)`}>−{formatPaise(s.lateFeePaise)}</Field>}
                {!!s.damagePaise && <Field label="Damage">−{formatPaise(s.damagePaise)}</Field>}
                {!!s.unpaidRentPaise && <Field label="Unpaid rent">−{formatPaise(s.unpaidRentPaise)}</Field>}
                <Field label="Refunded"><span className="font-medium">{formatPaise(s.refundPaise)}</span></Field>
                {!!s.balanceDuePaise && <Field label="Balance due">{formatPaise(s.balanceDuePaise)}</Field>}
                <Field label="Settled">{formatDate(s.settledAt)}</Field>
              </dl>
            </Section>
          )}
          {!hidePeople && typeof r.customer === "object" && r.customer && (
            <Section title="Customer"><p className="text-sm">{r.customer.name}{r.customer.phone ? ` · ${r.customer.phone}` : ""}</p></Section>
          )}
        </div>
      </div>
    </div>
  );
}
