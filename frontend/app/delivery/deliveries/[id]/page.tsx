"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Loader2, MapPin, Phone } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ImageUpload, type UploadedImage } from "@/components/dashboard/image-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

interface Delivery {
  _id: string;
  status: string;
  scheduledDate: string;
  slotLabel?: string;
  installation: boolean;
  failureReason?: string;
  proofPhotos: UploadedImage[];
  customerConfirmation?: { name?: string; at?: string };
  history: Array<{ status: string; at: string; note?: string }>;
  address: { fullName: string; phone: string; line1: string; line2?: string; landmark?: string; areaName?: string; cityName: string; postalCode: string };
  orderItem?: { productSnapshot?: { name?: string; image?: string } };
}

/** The one action a staff member takes next, in order. */
const NEXT: Record<string, { status: string; label: string }> = {
  assigned: { status: "accepted", label: "Accept task" },
  accepted: { status: "on_the_way", label: "Start: I'm on the way" },
  on_the_way: { status: "arrived", label: "I've arrived" },
  delivered: { status: "completed", label: "Mark job complete" },
};

export default function DeliveryTaskPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ["staff-delivery", id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Delivery>(`/delivery/deliveries/${id}`).then((r) => r.data) });
  const [photos, setPhotos] = useState<UploadedImage[]>([]);
  const [receiver, setReceiver] = useState("");
  const [failReason, setFailReason] = useState("");
  const [showFail, setShowFail] = useState(false);

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post(`/delivery/deliveries/${id}/status`, body),
    onSuccess: async (_r, body) => {
      toast.success(body.status === "delivered" ? "Delivered. The customer's rental is now active." : `Marked ${humanize(String(body.status)).toLowerCase()}`);
      setShowFail(false);
      await Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: ["staff-tasks"] }), qc.invalidateQueries({ queryKey: ["delivery-dashboard"] })]);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong"),
  });

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  if (!d) return <Skeleton className="h-96 rounded-xl" />;
  const a = d.address;
  const next = NEXT[d.status];
  const canFail = ["assigned", "accepted", "on_the_way", "arrived"].includes(d.status);

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <PageHeader title={d.orderItem?.productSnapshot?.name ?? "Delivery"} description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={d.status} /> {formatDate(d.scheduledDate)} · {d.slotLabel}{d.installation ? " · installation" : ""}</span>} />

      <section className="grid gap-3 rounded-xl border bg-card p-4">
        <p className="font-medium">{a.fullName}</p>
        <p className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{[a.line1, a.line2, a.landmark, a.areaName, a.cityName, a.postalCode].filter(Boolean).join(", ")}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" size="lg"><a href={`tel:${a.phone}`}><Phone /> Call</a></Button>
          <Button asChild variant="outline" size="lg"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.line1}, ${a.areaName ?? ""}, ${a.cityName} ${a.postalCode}`)}`} target="_blank" rel="noopener noreferrer"><MapPin /> Directions</a></Button>
        </div>
      </section>

      {next && (
        <Button size="lg" className="h-12 text-base" disabled={update.isPending} onClick={() => update.mutate({ status: next.status })}>
          {update.isPending && <Loader2 className="animate-spin" />}{next.label}
        </Button>
      )}

      {d.status === "arrived" && (
        <section className="grid gap-4 rounded-xl border bg-card p-4">
          <h2 className="font-heading text-lg font-semibold">Hand over</h2>
          <div className="grid gap-1.5"><Label>Photo of the installed item</Label><ImageUpload value={photos} onChange={setPhotos} purpose="deliveries" max={4} label="Take photo" /></div>
          <div className="grid gap-1.5"><Label htmlFor="recv">Received by</Label><Input id="recv" autoComplete="off" placeholder="Name of the person who received it" value={receiver} onChange={(e) => setReceiver(e.target.value)} /></div>
          <Button size="lg" className="h-12 text-base" disabled={!photos.length || receiver.trim().length < 2 || update.isPending} onClick={() => update.mutate({ status: "delivered", photos, customerName: receiver.trim() })}>
            {update.isPending ? <Loader2 className="animate-spin" /> : <CircleCheck />} Confirm delivery
          </Button>
        </section>
      )}

      {canFail && (
        <section className="grid gap-2">
          {!showFail ? (
            <Button variant="ghost" className="text-destructive" onClick={() => setShowFail(true)}>Can&apos;t deliver?</Button>
          ) : (
            <div className="grid gap-2 rounded-xl border border-destructive/30 p-4">
              <Label htmlFor="fail">What happened?</Label>
              <Textarea id="fail" rows={2} value={failReason} onChange={(e) => setFailReason(e.target.value)} placeholder="e.g. Customer not reachable, lift not working" />
              <div className="flex gap-2">
                <Button variant="destructive" disabled={failReason.trim().length < 3 || update.isPending} onClick={() => update.mutate({ status: "failed", failureReason: failReason.trim() })}>Report failed delivery</Button>
                <Button variant="ghost" onClick={() => setShowFail(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </section>
      )}

      {d.customerConfirmation?.name && <p className="text-sm text-muted-foreground">Received by {d.customerConfirmation.name} at {formatDateTime(d.customerConfirmation.at)}</p>}
      {d.failureReason && d.status === "failed" && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">Failed: {d.failureReason}. The vendor will reschedule.</p>}

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">History</h2>
        <ol className="grid gap-1.5 text-sm">{d.history.map((h, i) => <li key={i} className="flex justify-between gap-2"><span>{humanize(h.status)}{h.note ? `: ${h.note}` : ""}</span><span className="text-muted-foreground">{formatDateTime(h.at)}</span></li>)}</ol>
      </section>
    </div>
  );
}
