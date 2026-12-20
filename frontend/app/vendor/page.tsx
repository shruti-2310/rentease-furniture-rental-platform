"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Ban, Boxes, CalendarClock, CircleCheck, CircleX, ClipboardCheck, Clock, IndianRupee, Package, Repeat, RotateCcw, Timer, Truck, Wrench } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatMonth, formatNumber, formatPaise, formatPaiseCompact } from "@/lib/format";
import { useMe } from "@/hooks/use-auth";
import { PageHeader } from "@/components/dashboard/page-header";
import { KpiCard, KpiGrid, KpiSkeleton } from "@/components/dashboard/kpi-card";
import { ChartCard } from "@/components/dashboard/charts";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";
import type { VendorStatus } from "@/types/auth";

interface VendorDashboard {
  kpis: Record<string, number>;
  charts: {
    revenue: Array<{ month: string; gross: number; net: number; commission: number }>;
    rentalOrders: Array<{ month: string; rentals: number }>;
    utilization: Array<{ product: string; rented: number; total: number; ratePct: number }>;
    popularProducts: Array<{ name: string; rentals: number; rating: number }>;
  };
  upcomingDeliveries: Array<{ _id: string; scheduledDate: string; slotLabel: string; status: string | null; address?: { areaName?: string; fullName?: string }; orderItem?: { productSnapshot?: { name?: string } } }>;
}

const STATUS_COPY: Record<Exclude<VendorStatus, "approved">, { icon: typeof Clock; title: string; body: string; tone: string }> = {
  pending: { icon: Clock, title: "Application under review", body: "You can prepare product drafts now. Submitting them for approval unlocks once your account is approved.", tone: "border-warning/30 bg-warning/5" },
  rejected: { icon: CircleX, title: "Application not approved", body: "See the reason below. Contact support if you'd like to re-apply.", tone: "border-destructive/30 bg-destructive/5" },
  suspended: { icon: Ban, title: "Account suspended", body: "Your listings are hidden from the marketplace. Contact support for help.", tone: "border-destructive/30 bg-destructive/5" },
};

export default function VendorOverview() {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["vendor-dashboard"], queryFn: () => api.get<VendorDashboard>("/vendor/dashboard").then((r) => r.data) });
  const status = me?.vendor?.status;
  const banner = status && status !== "approved" ? STATUS_COPY[status] : null;
  const k = q.data?.kpis ?? {};

  return (
    <div className="grid gap-6">
      <PageHeader
        title={me?.vendor?.businessName ?? "Vendor workspace"}
        description="Your rentals, stock and earnings at a glance."
        actions={<Button asChild size="sm"><Link href="/vendor/products/new">Add product</Link></Button>}
      />

      {banner && (
        <div className={`flex gap-3 rounded-xl border p-4 ${banner.tone}`} role="status">
          <banner.icon className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{banner.title}</p>
            <p className="text-sm text-muted-foreground">{banner.body}</p>
            {me?.vendor?.rejectionReason && <p className="mt-2 text-sm"><span className="font-medium">Reason:</span> {me.vendor.rejectionReason}</p>}
          </div>
        </div>
      )}
      {status === "approved" && k.pendingBookings > 0 && (
        <Link href="/vendor/bookings?status=pending" className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm hover:underline">
          <CircleCheck className="size-4 text-warning" aria-hidden /> {k.pendingBookings} new booking(s) waiting for your confirmation
        </Link>
      )}

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <KpiSkeleton />
      ) : (
        <>
          <KpiGrid className="xl:grid-cols-5">
            <KpiCard label="Earnings this month" value={formatPaise(k.monthlyRevenuePaise)} hint={`${formatPaise(k.monthlyGrossPaise)} gross`} icon={IndianRupee} href="/vendor/revenue" />
            <KpiCard label="Active rentals" value={formatNumber(k.activeRentals)} icon={CalendarClock} href="/vendor/rentals" />
            <KpiCard label="Pending bookings" value={formatNumber(k.pendingBookings)} icon={ClipboardCheck} href="/vendor/bookings?status=pending" attention={k.pendingBookings > 0} />
            <KpiCard label="Available stock" value={`${formatNumber(k.availableInventory)} / ${formatNumber(k.totalUnits)}`} hint="units free / total" icon={Boxes} href="/vendor/inventory" />
            <KpiCard label="Products" value={formatNumber(k.totalProducts)} icon={Package} href="/vendor/products" />
            <KpiCard label="Unpaid rent bills" value={formatNumber(k.pendingPayments)} hint={formatPaise(k.pendingPaymentsPaise)} icon={Clock} />
            <KpiCard label="Maintenance requests" value={formatNumber(k.maintenanceRequests)} icon={Wrench} href="/vendor/maintenance" attention={k.maintenanceRequests > 0} />
            <KpiCard label="Returns & extensions" value={`${formatNumber(k.returnRequests)} · ${formatNumber(k.extensionRequests)}`} hint="returns · extensions" icon={RotateCcw} href="/vendor/returns" attention={k.returnRequests + k.extensionRequests > 0} />
            <KpiCard label="Repeat customers" value={`${k.retentionPct}%`} hint={`${formatNumber(k.retainedCustomers)} of ${formatNumber(k.rentingCustomers)} came back`} icon={Repeat} />
            <KpiCard label="Avg. repair time" value={k.avgResolutionHours == null ? "—" : `${k.avgResolutionHours} h`} hint={`${formatNumber(k.resolvedTickets90d)} resolved, 90 days`} icon={Timer} href="/vendor/maintenance" />
          </KpiGrid>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Monthly earnings" description="Your share after platform commission" data={q.data.charts.revenue} xKey="month" kind="bar" series={[{ key: "net", label: "Earnings" }]} format={formatPaiseCompact} xFormat={formatMonth} />
            <ChartCard title="Rental orders" description="New rentals per month" data={q.data.charts.rentalOrders} xKey="month" kind="bar" series={[{ key: "rentals", label: "Rentals" }]} xFormat={formatMonth} />
            <ChartCard title="Product utilisation" description="Share of each product's units currently rented" data={q.data.charts.utilization} xKey="product" kind="hbar" series={[{ key: "ratePct", label: "Utilisation" }]} format={(v) => `${v}%`} />
            <section className="rounded-xl border bg-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-heading text-base font-semibold">Upcoming deliveries</h2>
                <Button asChild variant="ghost" size="sm"><Link href="/vendor/deliveries">All deliveries</Link></Button>
              </div>
              {q.data.kpis.unassignedDeliveries > 0 && (
                <p className="mb-2 flex items-center gap-2 text-sm text-warning"><Truck className="size-4" aria-hidden /> {q.data.kpis.unassignedDeliveries} delivery(ies) need a staff member</p>
              )}
              {q.data.upcomingDeliveries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No deliveries in the next 7 days.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {q.data.upcomingDeliveries.map((dl) => (
                    <li key={dl._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="font-medium">{formatDate(dl.scheduledDate)}</span>
                      <span className="text-muted-foreground">{dl.slotLabel}</span>
                      <span className="min-w-0 truncate">{dl.orderItem?.productSnapshot?.name} · {dl.address?.areaName}</span>
                      <StatusBadge status={dl.status ?? "unassigned"} className="ml-auto" />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-3 font-heading text-base font-semibold">Most rented products</h2>
            <ol className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
              {q.data.charts.popularProducts.map((p, i) => (
                <li key={p.name} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">#{i + 1}</p>
                  <p className="line-clamp-2 font-medium">{p.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatNumber(p.rentals)} rentals · {p.rating ? `${p.rating}★` : "no ratings"}</p>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}
