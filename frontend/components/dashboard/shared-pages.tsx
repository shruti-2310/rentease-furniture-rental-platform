"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
import { PageHeader } from "./page-header";
import { EmptyState, ErrorState } from "./states";
import { NOTIFICATIONS_KEY } from "./notification-bell";
import { Field } from "./detail-sheet";

interface Notification {
  _id: string;
  title: string;
  body: string;
  link?: string;
  type: string;
  readAt: string | null;
  createdAt: string;
}

/** Full notification inbox, shared by every role. */
export function NotificationsPage() {
  const qc = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: [...NOTIFICATIONS_KEY, "page", page, unreadOnly],
    queryFn: () => api.get<{ items: Notification[]; unreadCount: number }>("/notifications", { page, limit: 20, unread: unreadOnly ? "true" : undefined }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
  const markAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: refresh });
  const markOne = useMutation({ mutationFn: (id: string) => api.patch(`/notifications/${id}/read`), onSuccess: refresh });
  const data = q.data?.data;

  return (
    <div>
      <PageHeader
        title="Notifications"
        description={data ? `${data.unreadCount} unread` : undefined}
        actions={
          <>
            <Button variant={unreadOnly ? "secondary" : "outline"} size="sm" onClick={() => { setUnreadOnly((u) => !u); setPage(1); }}>{unreadOnly ? "Showing unread" : "Show unread only"}</Button>
            <Button size="sm" variant="outline" disabled={!data?.unreadCount || markAll.isPending} onClick={() => markAll.mutate()}><CheckCheck /> Mark all read</Button>
          </>
        }
      />
      <div className="rounded-xl border bg-card">
        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !data ? (
          <p className="p-6 text-sm text-muted-foreground">Loading…</p>
        ) : data.items.length === 0 ? (
          <EmptyState title="No notifications" />
        ) : (
          <ul className="divide-y">
            {data.items.map((n) => (
              <li key={n._id} className={cn("flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:gap-4", !n.readAt && "bg-accent/30")}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">
                    {!n.readAt && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    {n.link ? <Link href={n.link} className="hover:underline" onClick={() => !n.readAt && markOne.mutate(n._id)}>{n.title}</Link> : n.title}
                  </p>
                  {n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {formatDateTime(n.createdAt)}
                  {!n.readAt && <Button variant="ghost" size="xs" onClick={() => markOne.mutate(n._id)}>Mark read</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {q.data?.meta && q.data.meta.totalPages > 1 && (
          <div className="flex justify-end gap-2 border-t p-3">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= q.data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Account details + change password, shared by every role. */
export function ProfilePage({ extra }: { extra?: React.ReactNode }) {
  const { data: me } = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: () => api.post("/auth/change-password", { currentPassword: current, newPassword: next }),
    onSuccess: () => {
      toast.success("Password changed. Other devices have been signed out.");
      setCurrent("");
      setNext("");
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong"),
  });

  return (
    <div className="grid max-w-2xl gap-6">
      <PageHeader title="Profile & security" />
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-heading text-lg font-semibold">Account</h2>
        <dl className="grid gap-2">
          <Field label="Name">{me?.user.name}</Field>
          <Field label="Email">{me?.user.email}</Field>
          <Field label="Mobile">{me?.user.phone ?? "—"}</Field>
          {me?.user.referralCode && <Field label="Referral code"><code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{me.user.referralCode}</code></Field>}
        </dl>
      </section>
      {extra}
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-heading text-lg font-semibold">Change password</h2>
        <form className="grid gap-4 sm:max-w-sm" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="grid gap-1.5"><Label htmlFor="cur">Current password</Label><PasswordInput id="cur" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="new">New password</Label><PasswordInput id="new" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /><p className="text-xs text-muted-foreground">8+ characters with a letter and a number</p></div>
          <Button type="submit" className="w-fit" disabled={!current || !next || change.isPending}>{change.isPending && <Loader2 className="animate-spin" />}Update password</Button>
        </form>
      </section>
    </div>
  );
}
