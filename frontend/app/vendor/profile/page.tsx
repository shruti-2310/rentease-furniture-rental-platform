"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { BUSINESS_TYPES, BUSINESS_TYPE_LABEL, SERVICE_LABEL, VENDOR_SERVICES } from "@/lib/vendor";
import { formatBps } from "@/lib/format";
import { ProfilePage } from "@/components/dashboard/shared-pages";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { Field } from "@/components/dashboard/detail-sheet";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface VendorProfile {
  businessName: string;
  slug: string;
  businessType?: string | null;
  servicesOffered?: string[];
  legalName?: string;
  gstin?: string;
  pan?: string;
  description?: string;
  contactEmail: string;
  contactPhone: string;
  status: string;
  commissionBps: number | null;
  serviceAreas: Array<{ _id: string; name: string }>;
  address?: { line1?: string; line2?: string; postalCode?: string; city?: { _id: string; name: string } };
  bankDetails?: { accountName?: string; accountNumberLast4?: string; ifsc?: string };
}

const KEY = [["vendor-profile"]];

/** Business type and extra services: shown to customers on the public vendor page. */
function OfferingDialog({ v }: { v: VendorProfile }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(v.businessType ?? "");
  const [services, setServices] = useState<string[]>(v.servicesOffered ?? []);
  const save = useMutation({
    mutationFn: () => api.patch("/vendor/profile", { businessType: type, servicesOffered: services }),
    onSuccess: async () => {
      toast.success("Business type and services saved");
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["vendor-profile"] });
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : "Could not save"),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setType(v.businessType ?? ""); setServices(v.servicesOffered ?? []); } }}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Edit</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>What you offer</DialogTitle>
          <DialogDescription>Customers see this on your public page.</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">What do you rent out?</legend>
          <RadioGroup value={type} onValueChange={setType} className="grid gap-2">
            {BUSINESS_TYPES.map((t) => (
              <label key={t.value} className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                <RadioGroupItem value={t.value} className="mt-0.5" />
                <span><span className="block font-medium">{t.label}</span><span className="text-xs text-muted-foreground">{t.hint}</span></span>
              </label>
            ))}
          </RadioGroup>
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Services you offer</legend>
          <div className="flex flex-wrap gap-2">
            {VENDOR_SERVICES.map((s) => (
              <label key={s.value} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                <Checkbox checked={services.includes(s.value)} onCheckedChange={(on) => setServices((cur) => (on ? [...cur, s.value] : cur.filter((x) => x !== s.value)))} />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!type || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="animate-spin" />}Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Business() {
  const q = useQuery({ queryKey: ["vendor-profile"], queryFn: () => api.get<VendorProfile>("/vendor/profile").then((r) => r.data) });
  const v = q.data;
  if (!v) return <section className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">Loading business profile…</section>;
  return (
    <>
      <section className="rounded-xl border bg-card p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">Business <StatusBadge status={v.status} /></h2>
          <FormDialog
            title="Edit business details"
            trigger={<Button size="sm" variant="outline">Edit</Button>}
            fields={[
              { name: "businessName", label: "Business name", type: "text", required: true },
              { name: "legalName", label: "Legal name", type: "text" },
              { name: "gstin", label: "GSTIN", type: "text" },
              { name: "pan", label: "PAN", type: "text" },
              { name: "contactEmail", label: "Business email", type: "email", required: true },
              { name: "contactPhone", label: "Business phone", type: "tel", required: true },
              { name: "description", label: "About your business", type: "textarea" },
            ]}
            initial={{ businessName: v.businessName, legalName: v.legalName ?? "", gstin: v.gstin ?? "", pan: v.pan ?? "", contactEmail: v.contactEmail, contactPhone: v.contactPhone, description: v.description ?? "" }}
            path="/vendor/profile"
            method="PATCH"
            successMessage="Business details saved"
            invalidate={KEY}
          />
        </div>
        <dl className="grid gap-2">
          <Field label="Business">{v.businessName}</Field>
          <Field label="Legal name">{v.legalName || "—"}</Field>
          <Field label="GSTIN / PAN">{v.gstin || "—"} / {v.pan || "—"}</Field>
          <Field label="Contact">{v.contactEmail} · {v.contactPhone}</Field>
          <Field label="Address">{[v.address?.line1, v.address?.line2, v.address?.city?.name, v.address?.postalCode].filter(Boolean).join(", ") || "—"}</Field>
          <Field label="Cities served">{v.serviceAreas.map((c) => c.name).join(", ")}</Field>
          <Field label="Commission">{v.commissionBps === null ? "Platform default" : formatBps(v.commissionBps)}</Field>
        </dl>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold">What you offer</h2>
          <OfferingDialog v={v} />
        </div>
        <dl className="grid gap-2">
          <Field label="Rents out">{v.businessType ? BUSINESS_TYPE_LABEL[v.businessType] : "Not set"}</Field>
          <Field label="Services">{v.servicesOffered?.length ? v.servicesOffered.map((x) => SERVICE_LABEL[x] ?? x).join(", ") : "Delivery and pickup only"}</Field>
        </dl>
        {v.status === "approved" && (
          <Link href={`/vendors/${v.slug}`} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            View your public page <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        )}
      </section>
      <section className="rounded-xl border bg-card p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold">Payout account</h2>
          <FormDialog
            title="Payout bank account"
            description="We store only the last four digits; settlements are paid to this account."
            trigger={<Button size="sm" variant="outline">{v.bankDetails?.accountNumberLast4 ? "Change" : "Add"}</Button>}
            fields={[
              { name: "accountName", label: "Account holder name", type: "text", required: true, full: true },
              { name: "accountNumber", label: "Account number", type: "text", required: true },
              { name: "ifsc", label: "IFSC", type: "text", required: true },
            ]}
            path="/vendor/profile"
            method="PATCH"
            transform={(b) => ({ bankDetails: b })}
            successMessage="Payout account saved"
            invalidate={KEY}
          />
        </div>
        <p className="text-sm">{v.bankDetails?.accountNumberLast4 ? `${v.bankDetails.accountName} · ••••${v.bankDetails.accountNumberLast4} · ${v.bankDetails.ifsc}` : "No payout account added yet."}</p>
      </section>
    </>
  );
}

export default function VendorProfilePage() {
  return <ProfilePage extra={<Business />} />;
}
