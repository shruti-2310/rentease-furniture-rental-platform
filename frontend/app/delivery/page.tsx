"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CircleCheck, CircleX, Hammer, Truck } from "lucide-react";
import { TaskCard, type StaffTask } from "@/components/dashboard/task-card";
import { api } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/format";
import { useMe } from "@/hooks/use-auth";
import { PageHeader } from "@/components/dashboard/page-header";
import { KpiCard, KpiGrid, KpiSkeleton } from "@/components/dashboard/kpi-card";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";

export default function DeliveryToday() {
  const { data: me } = useMe();
  const stats = useQuery({ queryKey: ["delivery-dashboard"], queryFn: () => api.get<{ kpis: Record<string, number> }>("/delivery/dashboard").then((r) => r.data) });
  const tasks = useQuery({ queryKey: ["staff-tasks", "today"], queryFn: () => api.get<{ deliveries: StaffTask[]; pickups: StaffTask[] }>("/delivery/tasks", { scope: "today" }).then((r) => r.data) });
  const k = stats.data?.kpis ?? {};
  const list = [...(tasks.data?.deliveries ?? []), ...(tasks.data?.pickups ?? [])];

  return (
    <div className="grid gap-6">
      <PageHeader title={`Hi, ${me?.user.name.split(" ")[0] ?? ""}`} description={`Your tasks for ${formatDate(new Date())}`} />
      {!stats.data ? (
        <KpiSkeleton count={4} />
      ) : (
        <KpiGrid className="xl:grid-cols-4">
          <KpiCard label="Today" value={formatNumber(k.todayDeliveries + k.todayPickups)} hint={`${k.todayDeliveries} deliveries · ${k.todayPickups} pickups`} icon={Truck} />
          <KpiCard label="Upcoming" value={formatNumber(k.upcomingDeliveries + k.upcomingPickups)} icon={CalendarDays} href="/delivery/tasks?scope=upcoming" />
          <KpiCard label="Completed this month" value={formatNumber(k.completedThisMonth)} icon={CircleCheck} />
          <KpiCard label="Maintenance visits" value={formatNumber(k.openMaintenance)} icon={Hammer} href="/delivery/maintenance" />
          {k.failedDeliveries > 0 && <KpiCard label="Failed deliveries" value={formatNumber(k.failedDeliveries)} icon={CircleX} attention />}
        </KpiGrid>
      )}
      <section>
        <h2 className="mb-3 font-heading text-lg font-semibold">Today&apos;s tasks</h2>
        {tasks.isError ? (
          <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} />
        ) : !tasks.data ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : list.length === 0 ? (
          <div className="rounded-xl border bg-card"><EmptyState title="No tasks for today" description="Upcoming tasks appear under All tasks." action={<Button asChild size="sm" variant="outline"><Link href="/delivery/tasks?scope=upcoming">See upcoming</Link></Button>} /></div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">{list.map((t) => <TaskCard key={`${t.kind}-${t._id}`} t={t} />)}</ul>
        )}
      </section>
    </div>
  );
}
