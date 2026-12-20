"use client";

import { useQuery } from "@tanstack/react-query";
import { IndianRupee, Percent, Wallet, Clock } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatMonth, formatPaise, formatPaiseCompact } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { KpiCard, KpiGrid, KpiSkeleton } from "@/components/dashboard/kpi-card";
import { ChartCard } from "@/components/dashboard/charts";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";

interface Revenue { period: string; grossPaise: number; commissionPaise: number; netPaise: number; settledPaise: number; pendingPaise: number }
interface Settlement { _id: string; period: string; grossPaise: number; commissionPaise: number; netPayablePaise: number; status: string; paidAt?: string; reference?: string }

export default function VendorRevenuePage() {
  const month = useQuery({ queryKey: ["vendor-revenue"], queryFn: () => api.get<Revenue>("/vendor/revenue").then((r) => r.data) });
  const dash = useQuery({ queryKey: ["vendor-dashboard"], queryFn: () => api.get<{ charts: { revenue: Array<{ month: string; gross: number; net: number; commission: number }> } }>("/vendor/dashboard").then((r) => r.data) });
  const m = month.data;
  return (
    <div className="grid gap-6">
      <PageHeader title="Revenue & payouts" description="Earnings are your rent after platform commission, plus delivery and installation charges. Deposits are held by the platform and are not revenue." />
      {!m ? <KpiSkeleton count={4} /> : (
        <KpiGrid className="xl:grid-cols-4">
          <KpiCard label={`Gross (${formatMonth(m.period)})`} value={formatPaise(m.grossPaise)} icon={IndianRupee} />
          <KpiCard label="Platform commission" value={formatPaise(m.commissionPaise)} icon={Percent} />
          <KpiCard label="Your earnings" value={formatPaise(m.netPaise)} icon={Wallet} />
          <KpiCard label="Not yet paid out" value={formatPaise(m.pendingPaise)} hint={`${formatPaise(m.settledPaise)} settled`} icon={Clock} />
        </KpiGrid>
      )}
      {dash.data && (
        <ChartCard
          title="Monthly revenue"
          description="Gross rent collected and the platform's commission"
          data={dash.data.charts.revenue}
          xKey="month"
          kind="bar"
          series={[{ key: "net", label: "Your earnings" }, { key: "commission", label: "Commission" }]}
          format={formatPaiseCompact}
          xFormat={formatMonth}
        />
      )}
      <section>
        <h2 className="mb-3 font-heading text-lg font-semibold">Settlements</h2>
        <ResourceList<Settlement>
          queryKey="vendor-settlements"
          endpoint="/vendor/settlements"
          columns={[
            { key: "p", header: "Month", cell: (r) => <span className="font-medium">{formatMonth(r.period)}</span> },
            { key: "g", header: "Gross", className: "text-right tabular-nums", cell: (r) => formatPaise(r.grossPaise), hideBelow: "sm" },
            { key: "c", header: "Commission", className: "text-right tabular-nums", cell: (r) => formatPaise(r.commissionPaise), hideBelow: "md" },
            { key: "n", header: "Payout", className: "text-right font-medium tabular-nums", cell: (r) => formatPaise(r.netPayablePaise) },
            { key: "s", header: "Status", cell: (r) => <span><StatusBadge status={r.status} />{r.reference && <span className="block text-xs text-muted-foreground">{r.reference} · {formatDate(r.paidAt)}</span>}</span> },
          ]}
          empty={{ title: "No settlements yet", description: "The platform generates settlements monthly." }}
        />
      </section>
    </div>
  );
}
