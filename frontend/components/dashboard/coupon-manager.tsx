"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { formatBps, formatDate, formatNumber, formatPaise } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { PageHeader } from "./page-header";
import { ResourceList } from "./resource-list";
import { StatusBadge } from "./status-badge";
import { FormDialog, type FieldDef } from "./form-dialog";
import { ActionButton } from "./action-button";

interface CouponRow {
  _id: string;
  code: string;
  description?: string;
  type: "fixed" | "percent";
  valuePaise: number;
  valueBps: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  usageLimit: number | null;
  usedCount: number;
  perUserLimit: number;
  validFrom: string;
  validTo: string;
  isActive: boolean;
  vendor?: { businessName: string } | null;
}

const FIELDS: FieldDef[] = [
  { name: "code", label: "Code", type: "text", required: true, placeholder: "WELCOME10", hint: "Letters, numbers and dashes" },
  { name: "type", label: "Discount type", type: "select", required: true, options: [{ value: "percent", label: "Percentage" }, { value: "fixed", label: "Fixed amount" }] },
  { name: "valueBps", label: "Percentage", type: "percent", hint: "For percentage coupons" },
  { name: "valuePaise", label: "Fixed amount", type: "money", hint: "For fixed coupons" },
  { name: "maxDiscountPaise", label: "Maximum discount", type: "money" },
  { name: "minOrderPaise", label: "Minimum first-month rent", type: "money" },
  { name: "usageLimit", label: "Total uses", type: "number", min: 1, hint: "Empty = unlimited" },
  { name: "perUserLimit", label: "Uses per customer", type: "number", min: 1 },
  { name: "validFrom", label: "Valid from", type: "date", required: true },
  { name: "validTo", label: "Valid until", type: "date", required: true },
  { name: "description", label: "Description (shown to customers)", type: "text", full: true },
];

/** Coupon list + create; admin manages platform-wide coupons, vendors their own. */
export function CouponManager({ endpoint, queryKey, title, description }: { endpoint: string; queryKey: string; title: string; description: string }) {
  // Default validity: today → 30 days. Computed once, not on every render.
  const [[today, in30]] = useState(() => [new Date().toISOString().slice(0, 10), new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)]);
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <FormDialog
            title="New coupon"
            description="Discounts apply to first-month rent only and never to the refundable deposit."
            trigger={<Button size="sm"><Plus /> Coupon</Button>}
            fields={FIELDS}
            initial={{ type: "percent", perUserLimit: "1", validFrom: today, validTo: in30 }}
            path={endpoint}
            transform={(b) => {
              // Dates are whole days in India time: valid from the start of the first day to the end of the last.
              const out: Record<string, unknown> = {
                ...b,
                validFrom: `${b.validFrom}T00:00:00+05:30`,
                validTo: `${b.validTo}T23:59:59+05:30`,
                maxDiscountPaise: b.maxDiscountPaise ?? null,
                usageLimit: b.usageLimit ?? null,
              };
              if (b.type === "fixed") delete out.valueBps;
              else delete out.valuePaise;
              return out;
            }}
            successMessage="Coupon created"
            invalidate={[[queryKey]]}
            submitLabel="Create"
          />
        }
      />
      <ResourceList<CouponRow>
        queryKey={queryKey}
        endpoint={endpoint}
        search={{ placeholder: "Search code" }}
        filters={[{ param: "active", label: "State", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }] }]}
        columns={[
          { key: "code", header: "Code", cell: (r) => <span><span className="font-mono text-sm font-medium">{r.code}</span><span className="block text-xs text-muted-foreground">{r.description}</span></span> },
          { key: "value", header: "Discount", cell: (r) => <span>{r.type === "percent" ? `${formatBps(r.valueBps)} off` : `${formatPaise(r.valuePaise)} off`}<span className="block text-xs text-muted-foreground">{r.maxDiscountPaise ? `max ${formatPaise(r.maxDiscountPaise)}` : ""}{r.minOrderPaise ? ` · min ${formatPaise(r.minOrderPaise)}` : ""}</span></span> },
          { key: "scope", header: "Scope", cell: (r) => r.vendor?.businessName ?? "Platform-wide", hideBelow: "lg" },
          { key: "uses", header: "Used", cell: (r) => `${formatNumber(r.usedCount)}${r.usageLimit ? ` / ${formatNumber(r.usageLimit)}` : ""}`, hideBelow: "sm" },
          { key: "valid", header: "Valid", cell: (r) => `${formatDate(r.validFrom)} → ${formatDate(r.validTo)}`, hideBelow: "md" },
          { key: "state", header: "State", cell: (r) => <StatusBadge status={!r.isActive ? "inactive" : new Date(r.validTo) < new Date() ? "expired" : "active"} label={!r.isActive ? "Inactive" : new Date(r.validTo) < new Date() ? "Expired" : "Active"} /> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) => <ActionButton label={r.isActive ? "Deactivate" : "Activate"} size="xs" variant="outline" method="PATCH" path={`${endpoint}/${r._id}`} body={{ isActive: !r.isActive }} successMessage={r.isActive ? "Coupon deactivated" : "Coupon activated"} invalidate={[[queryKey]]} />,
          },
        ]}
      />
    </>
  );
}
