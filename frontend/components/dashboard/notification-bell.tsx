"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/format";

interface Notification {
  _id: string;
  title: string;
  body: string;
  link?: string;
  readAt: string | null;
  createdAt: string;
}

export const NOTIFICATIONS_KEY = ["notifications"];

export function NotificationBell({ allHref }: { allHref: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...NOTIFICATIONS_KEY, "bell"],
    queryFn: () => api.get<{ items: Notification[]; unreadCount: number }>("/notifications", { limit: 8 }).then((r) => r.data),
    refetchInterval: 60_000,
  });
  const markAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }) });
  const markOne = useMutation({ mutationFn: (id: string) => api.patch(`/notifications/${id}/read`), onSuccess: () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }) });
  const unread = q.data?.unreadCount ?? 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white" aria-hidden>
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,24rem)] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="ghost" size="xs" disabled={!unread || markAll.isPending} onClick={() => markAll.mutate()}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {q.data?.items.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">You&apos;re all caught up</li>}
          {q.data?.items.map((n) => (
            <li key={n._id} className={cn("border-b last:border-0", !n.readAt && "bg-accent/40")}>
              <Link
                href={n.link ?? allHref}
                onClick={() => !n.readAt && markOne.mutate(n._id)}
                className="block px-3 py-2.5 hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none"
              >
                <p className="flex items-start gap-2 text-sm font-medium">
                  {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                  <span className="min-w-0">{n.title}</span>
                </p>
                {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
              </Link>
            </li>
          ))}
        </ul>
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link href={allHref}>View all</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
