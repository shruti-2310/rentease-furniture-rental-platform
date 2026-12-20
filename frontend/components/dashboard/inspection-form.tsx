"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ImageUpload, type UploadedImage } from "./image-upload";

const CHECKLIST = ["Structure / body intact", "Surface and finish", "Moving parts and doors", "Electricals and cables (if any)", "Accessories and remotes returned", "Clean and odour-free"];
const GRADES = [
  { value: "excellent", label: "Excellent", hint: "Back to stock" },
  { value: "good", label: "Good", hint: "Back to stock" },
  { value: "fair", label: "Fair", hint: "Sent for maintenance" },
  { value: "damaged", label: "Damaged", hint: "Opens a damage claim" },
];

/**
 * Post-pickup inspection (vendor or assigned staff). A clean result settles the
 * deposit immediately; "damaged" opens a claim and holds the deposit for review.
 */
export function InspectionForm({ path, invalidate, trigger }: { path: string; invalidate: unknown[][]; trigger: React.ReactNode }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [checks, setChecks] = useState<Record<string, boolean>>(() => Object.fromEntries(CHECKLIST.map((c) => [c, true])));
  const [grade, setGrade] = useState("good");
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<UploadedImage[]>([]);
  const [estimate, setEstimate] = useState("");
  const damage = grade === "damaged";

  const m = useMutation({
    mutationFn: () =>
      api.post<{ settled: boolean; settlement?: { refundPaise: number } }>(path, {
        checklist: CHECKLIST.map((item) => ({ item, ok: checks[item] })),
        conditionGrade: grade,
        damageFound: damage,
        notes: notes || undefined,
        photos,
        ...(damage ? { estimatedDamagePaise: Math.round(Number(estimate) * 100) } : {}),
      }),
    onSuccess: async (r) => {
      toast.success(r.data.settled ? `Inspection saved. Deposit settled: ₹${(r.data.settlement?.refundPaise ?? 0) / 100} refunded.` : "Inspection saved. Damage claim sent for admin review.");
      setOpen(false);
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Inspection</DialogTitle>
          <DialogDescription>Check the returned item. A clean result refunds the deposit right away (minus any late or early-return fees).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Checklist</legend>
            {CHECKLIST.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <Checkbox checked={checks[c]} onCheckedChange={(v) => setChecks((s) => ({ ...s, [c]: v === true }))} /> {c}
              </label>
            ))}
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Condition</legend>
            <RadioGroup value={grade} onValueChange={setGrade} className="grid grid-cols-2 gap-2">
              {GRADES.map((g) => (
                <label key={g.value} className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                  <RadioGroupItem value={g.value} className="mt-0.5" />
                  <span>{g.label}<span className="block text-xs text-muted-foreground">{g.hint}</span></span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>
          {damage && (
            <div className="grid gap-1.5">
              <Label htmlFor="insp-est">Estimated repair cost (₹)</Label>
              <Input id="insp-est" type="number" min={1} step="0.01" inputMode="decimal" value={estimate} onChange={(e) => setEstimate(e.target.value)} />
              <p className="text-xs text-muted-foreground">An admin reviews this. Nothing is deducted until the customer agrees or a dispute is resolved.</p>
            </div>
          )}
          <div className="grid gap-1.5"><Label htmlFor="insp-notes">Notes</Label><Textarea id="insp-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={damage ? "Describe the damage" : "Optional"} /></div>
          <div className="grid gap-1.5"><Label>Photos{damage ? "" : " (optional)"}</Label><ImageUpload value={photos} onChange={setPhotos} purpose={damage ? "damage" : "pickups"} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={m.isPending || (damage && (!estimate || photos.length === 0 || !notes))} onClick={() => m.mutate()}>{m.isPending && <Loader2 className="animate-spin" />}Save inspection</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
