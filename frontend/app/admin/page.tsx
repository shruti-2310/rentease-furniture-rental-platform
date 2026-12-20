"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle, BadgeCheck, Boxes, Building2, CalendarClock, CircleAlert, Clock, IndianRupee, Info, Package, Repeat, RotateCcw, ShoppingBag, Timer, Users, Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatMonth, formatNumber, formatPaise, formatPaiseCompact, humanize, timeAgo } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { KpiCard, KpiGrid, KpiSkeleton } from "@/components/dashboard/kpi-card";
import { ChartCard, BreakdownList } from "@/components/dashboard/charts";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface AdminDashboard {
  kpis: Record<string, number>;
  charts: {
    revenue: Array<{ month: string; gross: number; commission: number }>;
    rentalGrowth: Array<{ month: string; rentals: number }>;
    customerGrowth: Array<{ month: string; customers: number }>;
    ordersByCategory: Array<{ category: string; orders: number }>;
    vendorPerformance: Array<{ vendor: string; grossPaise: number; netPaise: number }>;
    utilization: Record<string, number>;
    cityDistribution: Array<{ city: string; rentals: number }>;
  };
  recentOrders: Array<{ _id: string; orderNumber: string; status: string; paymentStatus: string; pricing: { payableNowPaise: number }; createdAt: string; customer?: { name: string }; address?: { cityName: string } }>;
  recentRegistrations: Array<{ _id: string; name: string; email: string; role: string; createdAt: string }>;
  pendingApprovals: { vendors: Array<{ _id: string; businessName: string; createdAt: string }>; products: Array<{ _id: string; name: string; vendor?: { businessName: string } }> };
  alerts: Array<{ level: "danger" | "warning" | "info"; text: string; href: string }>;
}

const ALERT_ICON = { danger: CircleAlert, warning: AlertTriangle, info: Info };
const ALERT_STYLE = { danger: "border-destructive/30 bg-destructive/5 text-destructive", warning: "border-warning/30 bg-warning/5 text-warning", info: "border-border bg-muted/40 text-foreground" };

export default function AdminOverview() {
  const q = useQuery({ queryKey: ["admin-dashboard"], queryFn: () => api.get<AdminDashboard>("/admin/dashboard").then((r) => r.data) });

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const k = d?.kpis ?? {};

  return (
    <div className="grid gap-6">
      <PageHeader title="Platform overview" description="Live figures from orders, rentals and payments." actions={<Button asChild variant="outline" size="sm"><Link href="/admin/reports">Reports</Link></Button>} />

      {d && d.alerts.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2" aria-label="Alerts">
          {d.alerts.map((a) => {
            const Icon = ALERT_ICON[a.level];
            return (
              <li key={a.text}>
                <Link href={a.href} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:underline", ALERT_STYLE[a.level])}>
                  <Icon className="size-4 shrink-0" aria-hidden /> {a.text}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {!d ? (
        <KpiSkeleton count={12} />
      ) : (
        <KpiGrid className="xl:grid-cols-6">
          <KpiCard label="Monthly recurring revenue" value={formatPaise(k.mrrPaise)} hint="Rent from rentals in progress" icon={IndianRupee} />
          <KpiCard label="Gross revenue (month)" value={formatPaise(k.grossRevenueThisMonthPaise)} hint={`${formatPaise(k.platformRevenueThisMonthPaise)} commission`} icon={IndianRupee} href="/admin/commissions" />
          <KpiCard label="Active rentals" value={formatNumber(k.activeRentals)} icon={CalendarClock} href="/admin/rentals" />
          <KpiCard label="Total orders" value={formatNumber(k.totalOrders)} icon={ShoppingBag} href="/admin/orders" />
          <KpiCard label="Customers" value={formatNumber(k.totalCustomers)} icon={Users} href="/admin/customers" />
          <KpiCard label="Vendors" value={`${formatNumber(k.activeVendors)} / ${formatNumber(k.totalVendors)}`} hint="active / total" icon={Building2} href="/admin/vendors" />
          <KpiCard label="Products" value={formatNumber(k.totalProducts)} hint={k.pendingProductApprovals ? `${k.pendingProductApprovals} awaiting review` : undefined} icon={Package} href="/admin/products" attention={k.pendingProductApprovals > 0} />
          <KpiCard label="Vendor approvals" value={formatNumber(k.pendingVendorApprovals)} icon={BadgeCheck} href="/admin/vendor-approvals" attention={k.pendingVendorApprovals > 0} />
          <KpiCard label="Pending payments" value={formatNumber(k.pendingPayments)} hint={formatPaise(k.pendingPaymentsPaise)} icon={Clock} href="/admin/payments?status=pending" attention={k.pendingPayments > 0} />
          <KpiCard label="Open maintenance" value={formatNumber(k.openMaintenanceTickets)} icon={Wrench} href="/admin/maintenance" />
          <KpiCard label="Pending returns" value={formatNumber(k.pendingReturns)} icon={RotateCcw} href="/admin/pickups" />
          <KpiCard label="Fleet utilisation" value={`${d.charts.utilization.ratePct}%`} hint={`${d.charts.utilization.rented} units rented`} icon={Boxes} href="/admin/inventory" />
          <KpiCard label="Customer retention" value={`${k.retentionPct}%`} hint={`${formatNumber(k.retainedCustomers)} of ${formatNumber(k.rentingCustomers)} renters came back`} icon={Repeat} href="/admin/reports" />
          <KpiCard label="Avg. repair time" value={k.avgResolutionHours == null ? "—" : `${k.avgResolutionHours} h`} hint={`${formatNumber(k.resolvedTickets90d)} tickets resolved, 90 days`} icon={Timer} href="/admin/maintenance" />
        </KpiGrid>
      )}

      {!d ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Revenue"
              description="Rent, delivery and installation collected, by month"
              data={d.charts.revenue}
              xKey="month"
              kind="line"
              series={[{ key: "gross", label: "Gross revenue" }, { key: "commission", label: "Platform commission" }]}
              format={formatPaiseCompact}
              xFormat={formatMonth}
            />
            <ChartCard title="New rentals" description="Rentals started per month" data={d.charts.rentalGrowth} xKey="month" kind="bar" series={[{ key: "rentals", label: "Rentals" }]} xFormat={formatMonth} />
            <ChartCard title="Orders by category" data={d.charts.ordersByCategory} xKey="category" kind="hbar" series={[{ key: "orders", label: "Units ordered" }]} />
            <ChartCard title="Top vendors" description="Gross revenue, last 6 months" data={d.charts.vendorPerformance} xKey="vendor" kind="hbar" series={[{ key: "grossPaise", label: "Gross revenue" }]} format={formatPaiseCompact} />
            <ChartCard title="New customers" data={d.charts.customerGrowth} xKey="month" kind="bar" series={[{ key: "customers", label: "Sign-ups" }]} xFormat={formatMonth} />
            <ChartCard title="Rentals by city" description="Rentals currently in progress" data={d.charts.cityDistribution} xKey="city" kind="hbar" series={[{ key: "rentals", label: "Active rentals" }]} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="rounded-xl border bg-card p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-heading text-base font-semibold">Recent orders</h2>
                <Button asChild variant="ghost" size="sm"><Link href="/admin/orders">View all</Link></Button>
              </div>
              <ul className="divide-y">
                {d.recentOrders.map((o) => (
                  <li key={o._id}>
                    <Link href={`/admin/orders/${o._id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm hover:bg-accent/40">
                      <span className="font-medium">{o.orderNumber}</span>
                      <span className="text-muted-foreground">{o.customer?.name} · {o.address?.cityName}</span>
                      <span className="ml-auto tabular-nums">{formatPaise(o.pricing.payableNowPaise)}</span>
                      <StatusBadge status={o.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-heading text-base font-semibold">Inventory status</h2>
              <BreakdownList
                items={["rented", "reserved", "available", "maintenance", "inspection", "damaged"].map((s) => ({ label: humanize(s), value: d.charts.utilization[s] ?? 0 }))}
                format={(v) => `${formatNumber(v)} units`}
              />
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-heading text-base font-semibold">Vendors awaiting approval</h2>
              {d.pendingApprovals.vendors.length === 0 ? <p className="text-sm text-muted-foreground">None right now.</p> : (
                <ul className="divide-y text-sm">
                  {d.pendingApprovals.vendors.map((v) => (
                    <li key={v._id} className="flex items-center justify-between py-2">
                      <span>{v.businessName}<span className="block text-xs text-muted-foreground">Applied {formatDate(v.createdAt)}</span></span>
                      <Button asChild size="xs" variant="outline"><Link href={`/admin/vendors/${v._id}`}>Review</Link></Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-heading text-base font-semibold">Products awaiting review</h2>
              {d.pendingApprovals.products.length === 0 ? <p className="text-sm text-muted-foreground">None right now.</p> : (
                <ul className="divide-y text-sm">
                  {d.pendingApprovals.products.map((p) => (
                    <li key={p._id} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0 truncate">{p.name}<span className="block text-xs text-muted-foreground">{p.vendor?.businessName}</span></span>
                      <Button asChild size="xs" variant="outline"><Link href={`/admin/products?status=pending_approval`}>Review</Link></Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-heading text-base font-semibold">Recent registrations</h2>
              <ul className="divide-y text-sm">
                {d.recentRegistrations.map((u) => (
                  <li key={u._id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0 truncate">{u.name}<span className="block truncate text-xs text-muted-foreground">{u.email}</span></span>
                    <span className="shrink-0 text-right text-xs text-muted-foreground">{humanize(u.role)}<br />{timeAgo(u.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
