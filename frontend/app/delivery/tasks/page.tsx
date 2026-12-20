"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { TaskCard, type StaffTask } from "@/components/dashboard/task-card";
import { useUrlParam } from "@/components/dashboard/resource-list";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AllTasksPage() {
  const [scopeParam, setScope] = useUrlParam("scope");
  const scope = scopeParam || "upcoming";
  const q = useQuery({ queryKey: ["staff-tasks", scope], queryFn: () => api.get<{ deliveries: StaffTask[]; pickups: StaffTask[] }>("/delivery/tasks", { scope, open: scope === "all" ? "false" : "true" }).then((r) => r.data) });
  const list = [...(q.data?.deliveries ?? []), ...(q.data?.pickups ?? [])].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  return (
    <>
      <PageHeader title="Tasks" description="Deliveries and pickups assigned to you." />
      <Tabs value={scope} onValueChange={(v) => setScope(v)} className="mb-4">
        <TabsList>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="upcoming">Next 14 days</TabsTrigger>
          <TabsTrigger value="all">History</TabsTrigger>
        </TabsList>
      </Tabs>
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : list.length === 0 ? (
        <div className="rounded-xl border bg-card"><EmptyState title="Nothing here" /></div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">{list.map((t) => <TaskCard key={`${t.kind}-${t._id}`} t={t} />)}</ul>
      )}
    </>
  );
}
