"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { ActionButton } from "@/components/dashboard/action-button";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { Button } from "@/components/ui/button";

interface Announcement { _id: string; title: string; body: string; audience: string; startsAt: string; endsAt?: string | null; isActive: boolean }
const KEY = ["admin-announcements"];

export default function AnnouncementsPage() {
  const q = useQuery({ queryKey: KEY, queryFn: () => api.get<Announcement[]>("/admin/content/announcements").then((r) => r.data) });
  return (
    <>
      <PageHeader
        title="Announcements"
        description="Banners shown in dashboards for a chosen audience. Optionally also sent as in-app notifications."
        actions={
          <FormDialog
            title="New announcement"
            trigger={<Button size="sm"><Plus /> Announcement</Button>}
            fields={[
              { name: "title", label: "Title", type: "text", required: true, full: true },
              { name: "body", label: "Message", type: "textarea", required: true },
              { name: "audience", label: "Audience", type: "select", required: true, options: ["all", "customer", "vendor", "delivery"].map((v) => ({ value: v, label: v === "all" ? "Everyone" : `${humanize(v)}s` })) },
              { name: "endsAt", label: "Show until", type: "date" },
              { name: "notifyUsers", label: "Also send an in-app notification to everyone in the audience", type: "checkbox" },
            ]}
            initial={{ audience: "all" }}
            path="/admin/content/announcements"
            successMessage="Announcement published"
            invalidate={[KEY]}
            submitLabel="Publish"
          />
        }
      />
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : q.data.length === 0 ? <div className="rounded-xl border bg-card"><EmptyState title="No announcements" /></div> : (
        <ul className="grid gap-3">
          {q.data.map((a) => (
            <li key={a._id} className="flex flex-col gap-2 rounded-xl border bg-card p-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{a.title}<StatusBadge status={a.isActive ? "active" : "inactive"} /><span className="text-xs font-normal text-muted-foreground">{a.audience === "all" ? "Everyone" : `${humanize(a.audience)}s`} · from {formatDate(a.startsAt)}{a.endsAt ? ` to ${formatDate(a.endsAt)}` : ""}</span></p>
                <p className="mt-1 text-sm text-muted-foreground">{a.body}</p>
              </div>
              <ActionButton label={a.isActive ? "Turn off" : "Turn on"} size="xs" variant="outline" method="PATCH" path={`/admin/content/announcements/${a._id}`} body={{ isActive: !a.isActive }} successMessage="Announcement updated" invalidate={[KEY]} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
