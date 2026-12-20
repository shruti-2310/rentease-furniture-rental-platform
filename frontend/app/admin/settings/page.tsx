"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatBps, formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { FormDialog, type FieldDef } from "@/components/dashboard/form-dialog";
import { Field } from "@/components/dashboard/detail-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface Settings {
  taxBps: number;
  defaultCommissionBps: number;
  holdMinutes: number;
  turnaroundDays: number;
  minLeadDays: number;
  maxAdvanceDays: number;
  lateFee: { perDayBps: number; graceDays: number };
  cancellationPolicy: { freeBeforeHours: number; feeBps: number };
  referral: { referrerRewardPaise: number; refereeDiscountPaise: number };
  supportEmail: string;
  supportPhone: string;
}
const KEY = [["admin-settings"]];

function Group({ title, fields, initial, transform, children }: { title: string; fields: FieldDef[]; initial: Record<string, string>; transform: (b: Record<string, unknown>) => Record<string, unknown>; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-heading text-base font-semibold">{title}</h2>
        <FormDialog title={title} trigger={<Button size="sm" variant="outline">Edit</Button>} fields={fields} initial={initial} path="/admin/settings" method="PATCH" transform={transform} successMessage="Settings saved" invalidate={KEY} />
      </div>
      <dl className="grid gap-2">{children}</dl>
    </section>
  );
}

export default function SettingsPage() {
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api.get<Settings>("/admin/settings").then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  return (
    <>
      <PageHeader title="System settings" description="Platform-wide rules. Changes apply to new orders immediately and are recorded in the audit log." />
      {!s ? <Skeleton className="h-96 rounded-xl" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Group
            title="Tax & commission"
            fields={[{ name: "taxBps", label: "GST", type: "percent", required: true }, { name: "defaultCommissionBps", label: "Default commission", type: "percent", required: true }]}
            initial={{ taxBps: String(s.taxBps / 100), defaultCommissionBps: String(s.defaultCommissionBps / 100) }}
            transform={(b) => b}
          >
            <Field label="GST">{formatBps(s.taxBps)} on rent, delivery and installation</Field>
            <Field label="Default commission">{formatBps(s.defaultCommissionBps)} of rent</Field>
          </Group>
          <Group
            title="Bookings"
            fields={[
              { name: "holdMinutes", label: "Checkout hold (minutes)", type: "number", min: 5, max: 120, required: true },
              { name: "turnaroundDays", label: "Days between rentals", type: "number", min: 0, max: 14, required: true },
              { name: "minLeadDays", label: "Earliest delivery (days ahead)", type: "number", min: 0, max: 14, required: true },
              { name: "maxAdvanceDays", label: "Latest delivery (days ahead)", type: "number", min: 1, max: 90, required: true },
            ]}
            initial={{ holdMinutes: String(s.holdMinutes), turnaroundDays: String(s.turnaroundDays), minLeadDays: String(s.minLeadDays), maxAdvanceDays: String(s.maxAdvanceDays) }}
            transform={(b) => b}
          >
            <Field label="Checkout hold">{s.holdMinutes} minutes to pay</Field>
            <Field label="Turnaround">{s.turnaroundDays} days between rentals of a unit</Field>
            <Field label="Delivery window">{s.minLeadDays} to {s.maxAdvanceDays} days ahead</Field>
          </Group>
          <Group
            title="Late returns & cancellations"
            fields={[
              { name: "perDayBps", label: "Late fee per day (% of monthly rent)", type: "percent", required: true },
              { name: "graceDays", label: "Grace days", type: "number", min: 0, max: 30, required: true },
              { name: "freeBeforeHours", label: "Free cancellation until (hours before delivery)", type: "number", min: 0, max: 168, required: true },
              { name: "feeBps", label: "Late cancellation fee (% of first month)", type: "percent", required: true },
            ]}
            initial={{ perDayBps: String(s.lateFee.perDayBps / 100), graceDays: String(s.lateFee.graceDays), freeBeforeHours: String(s.cancellationPolicy.freeBeforeHours), feeBps: String(s.cancellationPolicy.feeBps / 100) }}
            transform={(b) => ({ lateFee: { perDayBps: b.perDayBps, graceDays: b.graceDays }, cancellationPolicy: { freeBeforeHours: b.freeBeforeHours, feeBps: b.feeBps } })}
          >
            <Field label="Late fee">{formatBps(s.lateFee.perDayBps)} of monthly rent per day after {s.lateFee.graceDays} grace days</Field>
            <Field label="Cancellation">Free until {s.cancellationPolicy.freeBeforeHours}h before delivery, then {formatBps(s.cancellationPolicy.feeBps)} of first month</Field>
          </Group>
          <Group
            title="Referrals & support"
            fields={[
              { name: "referrerRewardPaise", label: "Referrer reward", type: "money", required: true },
              { name: "refereeDiscountPaise", label: "New customer discount", type: "money", required: true },
              { name: "supportEmail", label: "Support email", type: "email", required: true },
              { name: "supportPhone", label: "Support phone", type: "tel" },
            ]}
            initial={{ referrerRewardPaise: String(s.referral.referrerRewardPaise / 100), refereeDiscountPaise: String(s.referral.refereeDiscountPaise / 100), supportEmail: s.supportEmail, supportPhone: s.supportPhone }}
            transform={(b) => ({ referral: { referrerRewardPaise: b.referrerRewardPaise, refereeDiscountPaise: b.refereeDiscountPaise }, supportEmail: b.supportEmail, ...(b.supportPhone ? { supportPhone: b.supportPhone } : {}) })}
          >
            <Field label="Referral">Referrer gets {formatPaise(s.referral.referrerRewardPaise)}, new customer gets {formatPaise(s.referral.refereeDiscountPaise)} off</Field>
            <Field label="Support">{s.supportEmail}{s.supportPhone ? ` · ${s.supportPhone}` : ""}</Field>
          </Group>
        </div>
      )}
    </>
  );
}
