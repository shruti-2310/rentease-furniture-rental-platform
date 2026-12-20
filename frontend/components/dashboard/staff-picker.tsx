"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { StaffRow } from "./staff-manager";

/**
 * Assign a staff member (and optionally a date/slot) to a delivery or pickup.
 * `extra` decides which date fields are shown and how the body is built.
 */
export function StaffPicker({
  trigger, title, description, path, invalidate, dateField, slotCityId, successMessage,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  path: string;
  invalidate: unknown[][];
  /** "pickup": optional date + free-text window. "reschedule": date + delivery slot (no staff). */
  dateField?: "pickup" | "reschedule";
  slotCityId?: string;
  successMessage: string;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [staff, setStaff] = useState("");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState("");
  const [windowLabel, setWindowLabel] = useState("");
  const team = useQuery({ queryKey: ["vendor-staff"], queryFn: () => api.get<StaffRow[]>("/vendor/staff").then((r) => r.data), enabled: open && dateField !== "reschedule" });
  const slots = useQuery({
    queryKey: ["slots", slotCityId, date],
    queryFn: () => api.get<{ slots: Array<{ _id: string; label: string; available: boolean; remaining: number }> }>("/time-slots", { city: slotCityId, date }).then((r) => r.data.slots),
    enabled: open && dateField === "reschedule" && Boolean(slotCityId && date),
  });
  const m = useMutation({
    mutationFn: () =>
      api.post(path, dateField === "reschedule" ? { date, slotId: slot } : { staffUserId: staff, ...(dateField === "pickup" && date ? { date } : {}), ...(windowLabel ? { slotLabel: windowLabel } : {}) }),
    onSuccess: async () => {
      toast.success(successMessage);
      setOpen(false);
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong"),
  });
  const ready = dateField === "reschedule" ? Boolean(date && slot) : Boolean(staff);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        <div className="grid gap-4">
          {dateField !== "reschedule" && (
            <div className="grid gap-1.5">
              <Label>Staff member</Label>
              <Select value={staff} onValueChange={setStaff}>
                <SelectTrigger className="w-full"><SelectValue placeholder={team.isLoading ? "Loading…" : "Choose staff"} /></SelectTrigger>
                <SelectContent>{team.data?.filter((s) => s.status !== "inactive").map((s) => <SelectItem key={s.user._id} value={s.user._id}>{s.user.name} · {s.openTasks} open task(s)</SelectItem>)}</SelectContent>
              </Select>
              {team.data?.length === 0 && <p className="text-xs text-muted-foreground">Add staff under Delivery team first.</p>}
            </div>
          )}
          {dateField && (
            <div className="grid gap-1.5">
              <Label htmlFor="sp-date">{dateField === "pickup" ? "Pickup date (optional)" : "New delivery date"}</Label>
              <Input id="sp-date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setSlot(""); }} />
            </div>
          )}
          {dateField === "pickup" && <div className="grid gap-1.5"><Label htmlFor="sp-win">Time window (optional)</Label><Input id="sp-win" placeholder="10 AM – 1 PM" value={windowLabel} onChange={(e) => setWindowLabel(e.target.value)} /></div>}
          {dateField === "reschedule" && date && (
            <div className="grid gap-1.5">
              <Label>Slot</Label>
              <Select value={slot} onValueChange={setSlot}>
                <SelectTrigger className="w-full"><SelectValue placeholder={slots.isLoading ? "Loading…" : slots.data?.length === 0 ? "No slots that day" : "Choose a slot"} /></SelectTrigger>
                <SelectContent>{slots.data?.map((s) => <SelectItem key={s._id} value={s._id} disabled={!s.available}>{s.label}{s.available ? ` · ${s.remaining} left` : " · full"}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!ready || m.isPending} onClick={() => m.mutate()}>{m.isPending && <Loader2 className="animate-spin" />}Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
