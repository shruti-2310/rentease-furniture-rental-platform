"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DetailSheet, Field, Section } from "./detail-sheet";
import { StatusBadge } from "./status-badge";
import type { StaffRow } from "./staff-manager";

export interface Ticket {
  _id: string;
  ticketNumber: string;
  status: string;
  category: string;
  description: string;
  preferredDate?: string;
  resolution?: string;
  createdAt: string;
  photos?: Array<{ url: string }>;
  product?: { name: string };
  rental?: { rentalNumber: string };
  customer?: { name: string; phone?: string };
  assignee?: { _id: string; name: string; phone?: string } | null;
  address?: { line1: string; areaName?: string; cityName: string; postalCode: string; phone: string } | null;
  responses: Array<{ _id: string; by?: { name: string } | string; role: string; message: string; at: string }>;
}

/** What each manager role may do next from a status (mirrors the API's workflow). */
const NEXT: Record<string, string[]> = {
  open: ["in_progress", "rejected"],
  assigned: ["in_progress", "rejected"],
  in_progress: ["waiting_for_customer", "resolved"],
  waiting_for_customer: ["in_progress", "resolved"],
  resolved: ["closed"],
};

/**
 * Ticket drawer for vendors, admins (base = /vendor/maintenance or /admin/maintenance)
 * and technicians (/delivery/maintenance; cannot assign/reject/close).
 */
export function MaintenancePanel({ base, id, onClose, staffEndpoint, technician }: { base: string; id: string | null; onClose: () => void; staffEndpoint?: string; technician?: boolean }) {
  const qc = useQueryClient();
  const key = ["ticket", base, id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Ticket>(`${base}/${id}`).then((r) => r.data), enabled: Boolean(id) });
  const staff = useQuery({ queryKey: ["assignable-staff", staffEndpoint], queryFn: () => api.get<StaffRow[]>(staffEndpoint!).then((r) => r.data), enabled: Boolean(id && staffEndpoint) });
  const [next, setNext] = useState("");
  const [text, setText] = useState("");
  const [assignee, setAssignee] = useState("");
  const [reply, setReply] = useState("");

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: [`${base}-list`] })]);
  const errorMsg = (e: unknown) => (e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong");
  const update = useMutation({
    mutationFn: () =>
      api.post(`${base}/${id}/status`, {
        status: next,
        ...(next === "resolved" ? { resolution: text } : text ? { message: text } : {}),
        ...(next === "assigned" ? { assigneeUserId: assignee } : {}),
      }),
    onSuccess: async () => {
      toast.success("Ticket updated");
      setNext("");
      setText("");
      await refresh();
    },
    onError: (e) => toast.error(errorMsg(e)),
  });
  const send = useMutation({
    mutationFn: () => api.post(`${base}/${id}/responses`, { message: reply }),
    onSuccess: async () => {
      setReply("");
      await refresh();
    },
    onError: (e) => toast.error(errorMsg(e)),
  });

  const t = q.data;
  const options = t ? [...(t.status === "open" || t.status === "assigned" ? (technician ? [] : ["assigned"]) : []), ...(NEXT[t.status] ?? [])].filter((s) => !(technician && ["rejected", "closed"].includes(s))) : [];

  return (
    <DetailSheet open={Boolean(id)} onOpenChange={(o) => !o && onClose()} title={t ? `${t.ticketNumber} · ${humanize(t.category)}` : "Ticket"} description={t && <span className="flex items-center gap-2"><StatusBadge status={t.status} /> {t.product?.name}</span>}>
      {!t ? <Skeleton className="h-64" /> : (
        <>
          <dl className="grid gap-2">
            <Field label="Rental">{t.rental?.rentalNumber}</Field>
            {t.customer && <Field label="Customer">{t.customer.name}{t.customer.phone ? ` · ${t.customer.phone}` : ""}</Field>}
            {t.address && <Field label="Visit address">{t.address.line1}, {t.address.areaName} {t.address.cityName} {t.address.postalCode}</Field>}
            <Field label="Preferred date">{formatDate(t.preferredDate)}</Field>
            <Field label="Technician">{t.assignee?.name ?? "Not assigned"}</Field>
            <Field label="Opened">{formatDateTime(t.createdAt)}</Field>
            {t.resolution && <Field label="Resolution">{t.resolution}</Field>}
          </dl>
          {t.photos && t.photos.length > 0 && (
            // eslint-disable-next-line @next/next/no-img-element
            <div className="flex gap-2 overflow-x-auto">{t.photos.map((p) => <img loading="lazy" decoding="async" key={p.url} src={p.url} alt="" className="h-24 w-32 shrink-0 rounded-md border object-cover" />)}</div>
          )}

          {options.length > 0 && (
            <Section title="Update status">
              <div className="grid gap-2">
                <Select value={next} onValueChange={setNext}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Choose next step" /></SelectTrigger>
                  <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{humanize(o)}</SelectItem>)}</SelectContent>
                </Select>
                {next === "assigned" && (
                  <Select value={assignee} onValueChange={setAssignee}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Choose technician" /></SelectTrigger>
                    <SelectContent>{staff.data?.filter((s) => s.status !== "inactive").map((s) => <SelectItem key={s.user._id} value={s.user._id}>{s.user.name}{s.vendor ? "" : " (platform)"}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                {next && next !== "in_progress" && next !== "closed" && (
                  <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={next === "resolved" ? "What was done (shown to the customer)" : next === "rejected" ? "Why the request can't be accepted" : "Message to the customer"} />
                )}
                <Button disabled={!next || update.isPending || (next === "assigned" && !assignee)} onClick={() => update.mutate()} className="w-fit">{update.isPending && <Loader2 className="animate-spin" />}Update ticket</Button>
              </div>
            </Section>
          )}

          <Section title="Conversation">
            <ol className="grid gap-2">
              {t.responses.map((m) => (
                <li key={m._id} className={m.role === "customer" ? "mr-8 rounded-lg bg-muted p-3 text-sm" : "ml-8 rounded-lg bg-accent p-3 text-sm"}>
                  <p className="text-xs text-muted-foreground">{typeof m.by === "object" && m.by ? m.by.name : humanize(m.role)} · {formatDateTime(m.at)}</p>
                  <p className="mt-0.5 whitespace-pre-line">{m.message}</p>
                </li>
              ))}
            </ol>
            {!["closed", "rejected"].includes(t.status) && (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (reply.trim().length >= 2) send.mutate(); }}>
                <Textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" aria-label="Reply" />
                <Button type="submit" size="icon" disabled={reply.trim().length < 2 || send.isPending} aria-label="Send reply">{send.isPending ? <Loader2 className="animate-spin" /> : <Send />}</Button>
              </form>
            )}
          </Section>
        </>
      )}
    </DetailSheet>
  );
}
