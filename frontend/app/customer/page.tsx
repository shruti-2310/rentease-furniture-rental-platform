"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CreditCard, Truck, Wrench } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatNumber, formatPaise } from "@/lib/format";
import { useMe } from "@/hooks/use-auth";
import { PageHeader } from "@/components/dashboard/page-header";
import { KpiCard, KpiGrid, KpiSkeleton } from "@/components/dashboard/kpi-card";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";

interface CustomerDashboard {
  kpis: Record<string, number>;
  nextBill: { _id: string; amountPaise: number; dueDate: string; paymentNumber: string } | null;
  recentOrders: Array<{ _id: string; orderNumber: string; status: string; pricing: { payableNowPaise: number }; deliveryDate: string; createdAt: string }>;
  rentals: Array<{ _id: string; rentalNumber: string; status: string; startDate: string; endDate: string; monthlyRentPaise: number; product?: { name: string; slug: string; images?: Array<{ url: string; alt?: string }> } }>;
}

export default function CustomerOverview() {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["customer-dashboard"], queryFn: () => api.get<CustomerDashboard>("/customer/dashboard").then((r) => r.data) });
  const k = q.data?.kpis ?? {};

  return (
    <div className="grid gap-6">
      <PageHeader title={`Hello, ${me?.user.name.split(" ")[0] ?? ""}`} description="Your rentals, deliveries and payments." actions={<Button asChild size="sm"><Link href="/products">Browse products</Link></Button>} />

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <KpiSkeleton count={4} />
      ) : (
        <>
          {q.data.nextBill && (
            <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 sm:flex-row sm:items-center">
              <div className="flex-1">
                <p className="font-medium">Rent due {formatDate(q.data.nextBill.dueDate)}</p>
                <p className="text-sm text-muted-foreground">{formatPaise(q.data.nextBill.amountPaise)} including GST · {q.data.nextBill.paymentNumber}</p>
              </div>
              <Button asChild size="sm"><Link href="/customer/payments">Pay now</Link></Button>
            </div>
          )}

          <KpiGrid className="xl:grid-cols-4">
            <KpiCard label="Active rentals" value={formatNumber(k.activeRentals)} hint={k.endingSoon ? `${k.endingSoon} ending within 2 weeks` : undefined} icon={CalendarClock} href="/customer/rentals" />
            <KpiCard label="Upcoming deliveries" value={formatNumber(k.upcomingDeliveries)} icon={Truck} href="/customer/orders" />
            <KpiCard label="Pending payments" value={formatNumber(k.pendingPayments)} hint={k.pendingPayments ? formatPaise(k.pendingPaymentsPaise) : undefined} icon={CreditCard} href="/customer/payments" attention={k.pendingPayments > 0} />
            <KpiCard label="Open tickets" value={formatNumber(k.openTickets)} icon={Wrench} href="/customer/maintenance" />
          </KpiGrid>

          <div className="grid gap-4 lg:grid-cols-5">
            <section className="min-w-0 rounded-xl border bg-card p-4 lg:col-span-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-heading text-base font-semibold">Your rentals</h2>
                <Button asChild variant="ghost" size="sm"><Link href="/customer/rentals">View all</Link></Button>
              </div>
              {q.data.rentals.length === 0 ? (
                <EmptyState title="No rentals yet" description="Furnish your home on flexible monthly plans." action={<Button asChild size="sm"><Link href="/products">Start browsing</Link></Button>} />
              ) : (
                <ul className="divide-y">
                  {q.data.rentals.map((r) => (
                    <li key={r._id}>
                      <Link href={`/customer/rentals/${r._id}`} className="flex items-center gap-3 py-2.5 hover:bg-accent/40">
                        {r.product?.images?.[0] && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img loading="lazy" decoding="async" src={r.product.images[0].url} alt="" className="size-12 shrink-0 rounded-lg border object-cover" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{r.product?.name}</span>
                          <span className="block text-xs text-muted-foreground">{formatDate(r.startDate)} → {formatDate(r.endDate)} · {formatPaise(r.monthlyRentPaise)}/mo</span>
                        </span>
                        <StatusBadge status={r.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="min-w-0 rounded-xl border bg-card p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-heading text-base font-semibold">Recent orders</h2>
                <Button asChild variant="ghost" size="sm"><Link href="/customer/orders">View all</Link></Button>
              </div>
              {q.data.recentOrders.length === 0 ? (
                <p className="text-sm text-muted-foreground">No orders yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {q.data.recentOrders.map((o) => (
                    <li key={o._id}>
                      <Link href={`/customer/orders/${o._id}`} className="flex flex-wrap items-center gap-x-2 py-2.5 hover:bg-accent/40">
                        <span className="font-medium">{o.orderNumber}</span>
                        <span className="text-xs text-muted-foreground">{formatDate(o.createdAt)}</span>
                        <StatusBadge status={o.status} className="ml-auto" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
