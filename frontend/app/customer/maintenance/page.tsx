"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { DetailSheet, Field, Section } from "@/components/dashboard/detail-sheet";
import { ImageUpload, type UploadedImage } from "@/components/dashboard/image-upload";
import { ActionButton } from "@/components/dashboard/action-button";
import type { Ticket } from "@/components/dashboard/maintenance-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const CATEGORIES = [["not_working", "Not working"], ["damage", "Damage"], ["noise", "Noise"], ["installation", "Installation"], ["cleaning", "Cleaning"], ["other", "Other"]];
const KEY = ["my-tickets"];
const errText = (e: unknown) => (e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong");

function NewTicket({ open, setOpen, rentalId }: { open: boolean; setOpen: (o: boolean) => void; rentalId: string }) {
  const qc = useQueryClient();
  const rentals = useQuery({ queryKey: ["my-rentals"], queryFn: () => api.get<Array<{ _id: string; status: string; product?: { name: string }; rentalNumber: string }>>("/rentals", { limit: 100 }).then((r) => r.data), enabled: open });
  const eligible = (rentals.data ?? []).filter((r) => ["active", "extension_requested", "return_requested", "pickup_scheduled"].includes(r.status));
  const [rental, setRental] = useState(rentalId);
  const [category, setCategory] = useState("not_working");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState("");
  const [photos, setPhotos] = useState<UploadedImage[]>([]);
  const m = useMutation({
    mutationFn: () => api.post("/maintenance", { rentalId: rental, category, description, photos, preferredDate: date || undefined }),
    onSuccess: async () => { toast.success("Request sent to the vendor"); setOpen(false); setDescription(""); setPhotos([]); await qc.invalidateQueries({ queryKey: KEY }); },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader><DialogTitle>Report a problem</DialogTitle><DialogDescription>Repairs for normal wear and tear are free during your rental.</DialogDescription></DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5"><Label>Item</Label>
            <Select value={rental} onValueChange={setRental}><SelectTrigger className="w-full"><SelectValue placeholder={eligible.length ? "Choose" : "No items with you right now"} /></SelectTrigger><SelectContent>{eligible.map((r) => <SelectItem key={r._id} value={r._id}>{r.product?.name} ({r.rentalNumber})</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="grid gap-1.5"><Label>Issue</Label>
            <Select value={category} onValueChange={setCategory}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="t-desc">What&apos;s wrong?</Label><Textarea id="t-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} /><p className="text-xs text-muted-foreground">At least 10 characters</p></div>
          <div className="grid gap-1.5"><Label htmlFor="t-date">Preferred visit date (optional)</Label><Input id="t-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Photos (optional)</Label><ImageUpload value={photos} onChange={setPhotos} purpose="maintenance" /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!rental || description.trim().length < 10 || m.isPending} onClick={() => m.mutate()}>{m.isPending && <Loader2 className="animate-spin" />}Send request</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TicketSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ["my-ticket", id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Ticket>(`/maintenance/${id}`).then((r) => r.data), enabled: Boolean(id) });
  const [reply, setReply] = useState("");
  const send = useMutation({
    mutationFn: () => api.post(`/maintenance/${id}/responses`, { message: reply }),
    onSuccess: async () => { setReply(""); await Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: KEY })]); },
    onError: (e) => toast.error(errText(e)),
  });
  const t = q.data;
  return (
    <DetailSheet open={Boolean(id)} onOpenChange={(o) => !o && onClose()} title={t ? `${t.ticketNumber} · ${humanize(t.category)}` : "Request"} description={t && <span className="flex items-center gap-2"><StatusBadge status={t.status} /> {t.product?.name}</span>}>
      {!t ? <Skeleton className="h-64" /> : (
        <>
          <dl className="grid gap-2">
            <Field label="Technician">{t.assignee ? `${t.assignee.name}${t.assignee.phone ? ` · ${t.assignee.phone}` : ""}` : "Not assigned yet"}</Field>
            <Field label="Preferred date">{formatDate(t.preferredDate)}</Field>
            {t.resolution && <Field label="Resolution">{t.resolution}</Field>}
          </dl>
          {t.status === "resolved" && (
            <div className="flex flex-wrap gap-2 rounded-lg bg-muted p-3">
              <p className="w-full text-sm">Is the problem fixed?</p>
              <ActionButton label="Yes, close it" size="sm" path={`/maintenance/${t._id}/close`} body={{ satisfied: true }} successMessage="Thanks! Ticket closed." invalidate={[key, KEY]} />
              <ActionButton label="No, still broken" size="sm" variant="outline" path={`/maintenance/${t._id}/close`} body={{ satisfied: false }} successMessage="Reopened. The vendor has been told." invalidate={[key, KEY]} />
            </div>
          )}
          <Section title="Messages">
            <ol className="grid gap-2">
              {t.responses.map((m) => (
                <li key={m._id} className={m.role === "customer" ? "ml-8 rounded-lg bg-accent p-3 text-sm" : "mr-8 rounded-lg bg-muted p-3 text-sm"}>
                  <p className="text-xs text-muted-foreground">{m.role === "customer" ? "You" : typeof m.by === "object" && m.by ? m.by.name : humanize(m.role)} · {formatDateTime(m.at)}</p>
                  <p className="mt-0.5 whitespace-pre-line">{m.message}</p>
                </li>
              ))}
            </ol>
            {!["closed", "rejected"].includes(t.status) && (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (reply.trim().length >= 2) send.mutate(); }}>
                <Textarea rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a message" aria-label="Message" />
                <Button type="submit" size="icon" disabled={reply.trim().length < 2 || send.isPending} aria-label="Send">{send.isPending ? <Loader2 className="animate-spin" /> : <Send />}</Button>
              </form>
            )}
          </Section>
        </>
      )}
    </DetailSheet>
  );
}

export default function MyMaintenancePage() {
  const params = useSearchParams();
  const preselected = params.get("new") ?? "";
  const [creating, setCreating] = useState(Boolean(preselected));
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Maintenance" description="Report a problem with something you're renting and follow the repair." actions={<Button size="sm" onClick={() => setCreating(true)}><Plus /> Report a problem</Button>} />
      <ResourceList<Ticket>
        queryKey="my-tickets"
        endpoint="/maintenance"
        onRowClick={(r) => setOpen(r._id)}
        columns={[
          { key: "t", header: "Request", cell: (r) => <span><span className="font-medium">{r.product?.name}</span><span className="block text-xs text-muted-foreground">{r.ticketNumber} · {humanize(r.category)}</span></span> },
          { key: "d", header: "Opened", cell: (r) => formatDate(r.createdAt), hideBelow: "sm" },
          { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ title: "No requests", description: "If anything stops working, report it here." }}
      />
      <NewTicket open={creating} setOpen={setCreating} rentalId={preselected} />
      <TicketSheet id={open} onClose={() => setOpen(null)} />
    </>
  );
}
