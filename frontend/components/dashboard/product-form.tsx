"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ImageUpload, type UploadedImage } from "./image-upload";

export interface ProductInput {
  name: string;
  description: string;
  category: string;
  subcategory: string | null;
  brand: string;
  condition: string;
  images: UploadedImage[];
  specifications: Array<{ key: string; value: string }>;
  depositPaise: number;
  deliveryChargePaise: number;
  installationAvailable: boolean;
  installationChargePaise: number;
  minTenureMonths: number;
  maxTenureMonths: number;
  extensionPolicy: { allowed: boolean; maxExtensionMonths: number };
  earlyReturnPolicy: { allowed: boolean; minMonthsBeforeReturn: number; feeBps: number; noticeDays: number };
}

interface CategoryNode { _id: string; name: string; children?: CategoryNode[] }
const TENURES = [3, 6, 9, 12, 18, 24];
const rupees = (p: number) => (p ? String(p / 100) : "");
const toPaise = (r: string) => Math.round(Number(r || 0) * 100);

function FieldBox({ id, label, error, hint, children, className }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {(error || hint) && <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error || hint}</p>}
    </div>
  );
}

/**
 * Product create/edit form. Prices are entered in rupees and sent as paise; the API
 * re-validates everything (category pairing, own-upload image URLs, tenure range).
 */
export function ProductForm({ initial, submitLabel, onSubmit }: { initial?: Partial<ProductInput>; submitLabel: string; onSubmit: (body: ProductInput) => Promise<unknown> }) {
  const cats = useQuery({ queryKey: ["categories-tree"], queryFn: () => api.get<CategoryNode[]>("/categories").then((r) => r.data) });
  const [v, setV] = useState({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    category: initial?.category ?? "",
    subcategory: initial?.subcategory ?? "",
    brand: initial?.brand ?? "",
    condition: initial?.condition ?? "new",
    deposit: rupees(initial?.depositPaise ?? 0),
    delivery: rupees(initial?.deliveryChargePaise ?? 0),
    installationAvailable: initial?.installationAvailable ?? false,
    installation: rupees(initial?.installationChargePaise ?? 0),
    minTenure: String(initial?.minTenureMonths ?? 3),
    maxTenure: String(initial?.maxTenureMonths ?? 24),
    extAllowed: initial?.extensionPolicy?.allowed ?? true,
    extMax: String(initial?.extensionPolicy?.maxExtensionMonths ?? 12),
    earlyAllowed: initial?.earlyReturnPolicy?.allowed ?? true,
    earlyMin: String(initial?.earlyReturnPolicy?.minMonthsBeforeReturn ?? 3),
    earlyFee: String((initial?.earlyReturnPolicy?.feeBps ?? 5000) / 100),
    earlyNotice: String(initial?.earlyReturnPolicy?.noticeDays ?? 7),
  });
  const [images, setImages] = useState<UploadedImage[]>(initial?.images ?? []);
  const [specs, setSpecs] = useState(initial?.specifications?.length ? initial.specifications : [{ key: "", value: "" }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof v, val: string | boolean) => setV((s) => ({ ...s, [k]: val }));
  const subs = cats.data?.find((c) => c._id === v.category)?.children ?? [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    setSaving(true);
    try {
      await onSubmit({
        name: v.name.trim(),
        description: v.description.trim(),
        category: v.category,
        subcategory: v.subcategory || null,
        brand: v.brand.trim(),
        condition: v.condition,
        images,
        specifications: specs.filter((s) => s.key.trim() && s.value.trim()),
        depositPaise: toPaise(v.deposit),
        deliveryChargePaise: toPaise(v.delivery),
        installationAvailable: v.installationAvailable,
        installationChargePaise: v.installationAvailable ? toPaise(v.installation) : 0,
        minTenureMonths: Number(v.minTenure),
        maxTenureMonths: Number(v.maxTenure),
        extensionPolicy: { allowed: v.extAllowed, maxExtensionMonths: Number(v.extMax) },
        earlyReturnPolicy: { allowed: v.earlyAllowed, minMonthsBeforeReturn: Number(v.earlyMin), feeBps: Math.round(Number(v.earlyFee) * 100), noticeDays: Number(v.earlyNotice) },
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.details) {
        setErrors(Object.fromEntries(Object.entries(err.details).map(([k, m]) => [k.split(".")[0], (m as string[])[0]])));
        setFormError("Please fix the highlighted fields.");
      } else setFormError(err instanceof ApiClientError ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}

      <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
        <h2 className="font-heading text-lg font-semibold sm:col-span-2">Listing</h2>
        <FieldBox id="p-name" label="Product name" error={errors.name} className="sm:col-span-2"><Input id="p-name" value={v.name} onChange={(e) => set("name", e.target.value)} /></FieldBox>
        <FieldBox id="p-cat" label="Category" error={errors.category}>
          <Select value={v.category} onValueChange={(c) => { set("category", c); set("subcategory", ""); }}>
            <SelectTrigger id="p-cat" className="w-full"><SelectValue placeholder="Choose" /></SelectTrigger>
            <SelectContent>{cats.data?.map((c) => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </FieldBox>
        <FieldBox id="p-sub" label="Subcategory (optional)" error={errors.subcategory}>
          <Select value={v.subcategory || "none"} onValueChange={(s) => set("subcategory", s === "none" ? "" : s)} disabled={subs.length === 0}>
            <SelectTrigger id="p-sub" className="w-full"><SelectValue placeholder={subs.length ? "Choose" : "None for this category"} /></SelectTrigger>
            <SelectContent><SelectItem value="none">None</SelectItem>{subs.map((s) => <SelectItem key={s._id} value={s._id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </FieldBox>
        <FieldBox id="p-brand" label="Brand" error={errors.brand}><Input id="p-brand" value={v.brand} onChange={(e) => set("brand", e.target.value)} /></FieldBox>
        <FieldBox id="p-cond" label="Condition">
          <Select value={v.condition} onValueChange={(c) => set("condition", c)}>
            <SelectTrigger id="p-cond" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{[["new", "New"], ["like_new", "Like new"], ["good", "Good"], ["fair", "Fair"]].map(([val, l]) => <SelectItem key={val} value={val}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </FieldBox>
        <FieldBox id="p-desc" label="Description" error={errors.description} hint="At least 20 characters. Mention size, material and what's included." className="sm:col-span-2"><Textarea id="p-desc" rows={5} value={v.description} onChange={(e) => set("description", e.target.value)} /></FieldBox>
        <div className="grid gap-1.5 sm:col-span-2"><Label>Photos</Label><ImageUpload value={images} onChange={setImages} purpose="products" max={10} />{errors.images && <p className="text-xs text-destructive">{errors.images}</p>}</div>
      </section>

      <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-3">
        <h2 className="font-heading text-lg font-semibold sm:col-span-3">Charges</h2>
        <FieldBox id="p-dep" label="Security deposit (₹)" error={errors.depositPaise} hint="Refundable, never taxed"><Input id="p-dep" type="number" min={0} step="0.01" inputMode="decimal" value={v.deposit} onChange={(e) => set("deposit", e.target.value)} /></FieldBox>
        <FieldBox id="p-del" label="Delivery charge (₹)" error={errors.deliveryChargePaise}><Input id="p-del" type="number" min={0} step="0.01" inputMode="decimal" value={v.delivery} onChange={(e) => set("delivery", e.target.value)} /></FieldBox>
        <div className="grid gap-1.5">
          <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={v.installationAvailable} onCheckedChange={(c) => set("installationAvailable", c === true)} /> Offer installation</label>
          <Input aria-label="Installation charge (₹)" type="number" min={0} step="0.01" inputMode="decimal" disabled={!v.installationAvailable} value={v.installation} onChange={(e) => set("installation", e.target.value)} placeholder="Charge in ₹" />
        </div>
      </section>

      <section className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
        <h2 className="font-heading text-lg font-semibold sm:col-span-2">Tenure & policies</h2>
        {(["minTenure", "maxTenure"] as const).map((k) => (
          <FieldBox key={k} id={`p-${k}`} label={k === "minTenure" ? "Minimum tenure" : "Maximum tenure"} error={errors[k === "minTenure" ? "minTenureMonths" : "maxTenureMonths"]}>
            <Select value={v[k]} onValueChange={(t) => set(k, t)}>
              <SelectTrigger id={`p-${k}`} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{TENURES.map((t) => <SelectItem key={t} value={String(t)}>{t} months</SelectItem>)}</SelectContent>
            </Select>
          </FieldBox>
        ))}
        <div className="grid gap-2 rounded-lg border p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={v.extAllowed} onCheckedChange={(c) => set("extAllowed", c === true)} /> Allow extensions</label>
          <FieldBox id="p-extmax" label="Up to (months in total)"><Input id="p-extmax" type="number" min={0} max={24} disabled={!v.extAllowed} value={v.extMax} onChange={(e) => set("extMax", e.target.value)} /></FieldBox>
        </div>
        <div className="grid gap-2 rounded-lg border p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={v.earlyAllowed} onCheckedChange={(c) => set("earlyAllowed", c === true)} /> Allow early returns</label>
          <div className="grid grid-cols-3 gap-2">
            <FieldBox id="p-emin" label="After (mo)"><Input id="p-emin" type="number" min={0} max={24} disabled={!v.earlyAllowed} value={v.earlyMin} onChange={(e) => set("earlyMin", e.target.value)} /></FieldBox>
            <FieldBox id="p-efee" label="Fee (% of 1 mo)"><Input id="p-efee" type="number" min={0} max={100} disabled={!v.earlyAllowed} value={v.earlyFee} onChange={(e) => set("earlyFee", e.target.value)} /></FieldBox>
            <FieldBox id="p-enot" label="Notice (days)"><Input id="p-enot" type="number" min={0} max={60} disabled={!v.earlyAllowed} value={v.earlyNotice} onChange={(e) => set("earlyNotice", e.target.value)} /></FieldBox>
          </div>
        </div>
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-5">
        <h2 className="font-heading text-lg font-semibold">Specifications</h2>
        {specs.map((s, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label="Specification name" placeholder="e.g. Size" value={s.key} onChange={(e) => setSpecs((x) => x.map((y, j) => (j === i ? { ...y, key: e.target.value } : y)))} />
            <Input aria-label="Specification value" placeholder="e.g. 60 × 78 in" value={s.value} onChange={(e) => setSpecs((x) => x.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} />
            <Button type="button" variant="ghost" size="icon" aria-label="Remove specification" onClick={() => setSpecs((x) => x.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setSpecs((x) => [...x, { key: "", value: "" }])}><Plus /> Add specification</Button>
      </section>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" />}{submitLabel}</Button></div>
    </form>
  );
}
