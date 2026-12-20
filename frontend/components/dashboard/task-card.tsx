"use client";

import Link from "next/link";
import { MapPin, Phone, RotateCcw, Truck } from "lucide-react";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "./status-badge";

export interface StaffTask {
  _id: string;
  kind: "delivery" | "pickup";
  scheduledDate: string;
  slotLabel?: string;
  status: string;
  installation?: boolean;
  address: { fullName: string; phone: string; line1: string; line2?: string; landmark?: string; areaName?: string; cityName: string; postalCode: string };
  orderItem?: { productSnapshot?: { name?: string } };
  rental?: { rentalNumber?: string; product?: { name?: string } };
}

export function TaskCard({ t }: { t: StaffTask }) {
  const product = t.kind === "delivery" ? t.orderItem?.productSnapshot?.name : t.rental?.product?.name;
  const href = `/delivery/${t.kind === "delivery" ? "deliveries" : "pickups"}/${t._id}`;
  return (
    <li className="rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent">
          {t.kind === "delivery" ? <Truck className="size-5 text-accent-foreground" aria-hidden /> : <RotateCcw className="size-5 text-accent-foreground" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t.kind} · {formatDate(t.scheduledDate)} · {t.slotLabel}</p>
          <p className="mt-0.5 font-medium">{product}{t.installation ? " (with installation)" : ""}</p>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground"><MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />{t.address.line1}, {t.address.areaName ?? ""} {t.address.cityName} {t.address.postalCode}</p>
        </div>
        <StatusBadge status={t.status} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm"><Link href={href}>Open task</Link></Button>
        <Button asChild size="sm" variant="outline"><a href={`tel:${t.address.phone}`}><Phone /> Call {t.address.fullName.split(" ")[0]}</a></Button>
        <Button asChild size="sm" variant="outline">
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${t.address.line1}, ${t.address.areaName ?? ""}, ${t.address.cityName} ${t.address.postalCode}`)}`} target="_blank" rel="noopener noreferrer"><MapPin /> Directions</a>
        </Button>
      </div>
    </li>
  );
}
