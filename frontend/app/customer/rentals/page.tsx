"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatDate, formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { useUrlParam } from "@/components/dashboard/resource-list";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Rental { _id: string; rentalNumber: string; status: string; startDate: string; endDate: string; monthlyRentPaise: number; depositPaise: number; product?: { name: string; slug: string; images?: Array<{ url: string }> }; vendor?: { businessName: string } }

const GROUPS: Record<string, string[]> = {
  current: ["pending", "confirmed", "scheduled", "active", "extension_requested", "return_requested", "pickup_scheduled", "inspection_pending", "disputed"],
  past: ["completed", "cancelled"],
};

export default function MyRentalsPage() {
  const [tabParam, setTab] = useUrlParam("tab");
  const tab = tabParam || "current";
  const q = useQuery({ queryKey: ["my-rentals"], queryFn: () => api.get<Rental[]>("/rentals", { limit: 100 }).then((r) => r.data) });
  const list = (q.data ?? []).filter((r) => GROUPS[tab].includes(r.status));
  return (
    <>
      <PageHeader title="My rentals" description="Extend, return or get help with anything you're renting." />
      <Tabs value={tab} onValueChange={setTab} className="mb-4">
        <TabsList><TabsTrigger value="current">Current</TabsTrigger><TabsTrigger value="past">Past</TabsTrigger></TabsList>
      </Tabs>
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : list.length === 0 ? (
        <div className="rounded-xl border bg-card"><EmptyState title={tab === "current" ? "Nothing rented right now" : "No past rentals"} action={tab === "current" ? <Button asChild size="sm"><Link href="/products">Browse products</Link></Button> : undefined} /></div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((r) => (
            <li key={r._id}>
              <Link href={`/customer/rentals/${r._id}`} className="flex gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-primary/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.product?.images?.[0] && <img loading="lazy" decoding="async" src={r.product.images[0].url} alt="" className="size-20 shrink-0 rounded-lg border object-cover" />}
                <span className="grid min-w-0 flex-1 content-start gap-1">
                  <span className="flex items-start justify-between gap-2"><span className="font-medium">{r.product?.name}</span><StatusBadge status={r.status} /></span>
                  <span className="text-xs text-muted-foreground">{r.vendor?.businessName} · {r.rentalNumber}</span>
                  <span className="text-sm">{formatDate(r.startDate)} → {formatDate(r.endDate)}</span>
                  <span className="text-sm text-muted-foreground">{formatPaise(r.monthlyRentPaise)}/month · deposit {formatPaise(r.depositPaise)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
