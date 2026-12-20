"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, PackageCheck, Phone } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ImageUpload, type UploadedImage } from "@/components/dashboard/image-upload";
import { InspectionForm } from "@/components/dashboard/inspection-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

interface Pickup {
  _id: string;
  status: string;
  scheduledDate?: string;
  slotLabel?: string;
  history: Array<{ status: string; at: string; note?: string }>;
  inspection?: { conditionGrade?: string; damageFound?: boolean; at?: string };
  address: { fullName: string; phone: string; line1: string; line2?: string; areaName?: string; cityName: string; postalCode: string };
  rental?: { rentalNumber: string; product?: { name: string }; unit?: { serialNumber: string } };
}

export default function PickupTaskPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ["staff-pickup", id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Pickup>(`/delivery/pickups/${id}`).then((r) => r.data) });
  const [photos, setPhotos] = useState<UploadedImage[]>([]);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: ["staff-tasks"] })]);
  const picked = useMutation({
    mutationFn: () => api.post(`/delivery/pickups/${id}/picked-up`, { photos }),
    onSuccess: async () => {
      toast.success("Collected. Now record the inspection.");
      await refresh();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : "Something went wrong"),
  });

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;
  if (!p) return <Skeleton className="h-96 rounded-xl" />;
  const a = p.address;

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <PageHeader title={`Pickup: ${p.rental?.product?.name ?? ""}`} description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={p.status} /> {formatDate(p.scheduledDate)}{p.slotLabel ? ` · ${p.slotLabel}` : ""} · unit {p.rental?.unit?.serialNumber}</span>} />
      <section className="grid gap-3 rounded-xl border bg-card p-4">
        <p className="font-medium">{a.fullName}</p>
        <p className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{[a.line1, a.line2, a.areaName, a.cityName, a.postalCode].filter(Boolean).join(", ")}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" size="lg"><a href={`tel:${a.phone}`}><Phone /> Call</a></Button>
          <Button asChild variant="outline" size="lg"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.line1}, ${a.areaName ?? ""}, ${a.cityName} ${a.postalCode}`)}`} target="_blank" rel="noopener noreferrer"><MapPin /> Directions</a></Button>
        </div>
      </section>

      {p.status === "scheduled" && (
        <section className="grid gap-4 rounded-xl border bg-card p-4">
          <h2 className="font-heading text-lg font-semibold">Collect the item</h2>
          <div className="grid gap-1.5"><Label>Photo at collection</Label><ImageUpload value={photos} onChange={setPhotos} purpose="pickups" max={4} label="Take photo" /></div>
          <Button size="lg" className="h-12 text-base" disabled={!photos.length || picked.isPending} onClick={() => picked.mutate()}>{picked.isPending ? <Loader2 className="animate-spin" /> : <PackageCheck />} Item collected</Button>
        </section>
      )}
      {p.status === "inspection_pending" && <InspectionForm path={`/delivery/pickups/${id}/inspection`} invalidate={[key, ["staff-tasks"]]} trigger={<Button size="lg" className="h-12 text-base">Record inspection</Button>} />}
      {p.inspection?.at && <p className="rounded-lg bg-muted px-3 py-2 text-sm">Inspected {formatDateTime(p.inspection.at)}: {humanize(p.inspection.conditionGrade)}{p.inspection.damageFound ? ", damage reported" : ""}.</p>}

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">History</h2>
        <ol className="grid gap-1.5 text-sm">{p.history.map((h, i) => <li key={i} className="flex justify-between gap-2"><span>{humanize(h.status)}{h.note ? `: ${h.note}` : ""}</span><span className="text-muted-foreground">{formatDateTime(h.at)}</span></li>)}</ol>
      </section>
    </div>
  );
}
