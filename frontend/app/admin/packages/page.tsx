"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatBps, formatPaise, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface Pkg {
  _id: string;
  name: string;
  kind: string;
  audience: string | null;
  bundleDiscountBps: number;
  isActive: boolean;
  items: Array<{ quantity: number; product: { _id: string; name: string; status: string } | null }>;
}
interface ProductOption { _id: string; name: string; minMonthlyPaise: number; vendor?: { businessName: string } }

const KEY = ["admin-packages"];

function NewPackageDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("room");
  const [audience, setAudience] = useState("none");
  const [discount, setDiscount] = useState("10");
  const [description, setDescription] = useState("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ProductOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  const results = useQuery({
    queryKey: ["package-product-search", search],
    queryFn: () => api.get<ProductOption[]>("/admin/products", { status: "approved", search, limit: 8 }).then((r) => r.data),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: () =>
      api.post("/admin/packages", {
        name,
        kind,
        audience: audience === "none" ? null : audience,
        description,
        bundleDiscountBps: Math.round(Number(discount || 0) * 100),
        items: picked.map((p) => ({ product: p._id, quantity: 1 })),
      }),
    onSuccess: async () => {
      toast.success("Package created");
      setOpen(false);
      await qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => setError(e instanceof ApiClientError ? (e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong"),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setName(""); setPicked([]); setError(null); } }}>
      <DialogTrigger asChild><Button size="sm"><Plus /> Package</Button></DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>New package</DialogTitle></DialogHeader>
        <div className="grid gap-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="pk-name">Name</Label><Input id="pk-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>Type</Label>
              <Select value={kind} onValueChange={setKind}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="room">Room package</SelectItem><SelectItem value="move_in">Move-in package</SelectItem></SelectContent></Select>
            </div>
            <div className="grid gap-1.5"><Label>Audience</Label>
              <Select value={audience} onValueChange={setAudience}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{["none", "student", "professional", "family", "relocation"].map((a) => <SelectItem key={a} value={a}>{a === "none" ? "Everyone" : humanize(a)}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="pk-disc">Bundle discount (%)</Label><Input id="pk-disc" type="number" min={0} max={50} step="0.5" value={discount} onChange={(e) => setDiscount(e.target.value)} /><p className="text-xs text-muted-foreground">Applies only when every item is rented together.</p></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="pk-desc">Description</Label><Textarea id="pk-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          </div>
          <div className="grid gap-2">
            <Label>Items ({picked.length})</Label>
            <ul className="flex flex-wrap gap-2">
              {picked.map((p) => <li key={p._id} className="flex items-center gap-1 rounded-full border bg-accent px-2.5 py-1 text-xs">{p.name}<button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPicked((x) => x.filter((y) => y._id !== p._id))}><X className="size-3" /></button></li>)}
            </ul>
            <div className="relative"><Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-8" placeholder="Search approved products" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
              {results.data?.filter((r) => !picked.some((p) => p._id === r._id)).map((r) => (
                <li key={r._id}><button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent/50" onClick={() => setPicked((x) => [...x, r])}><span>{r.name}<span className="block text-xs text-muted-foreground">{r.vendor?.businessName}</span></span><span className="text-xs tabular-nums">{formatPaise(r.minMonthlyPaise)}/mo</span></button></li>
              ))}
            </ul>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={!name || picked.length < 2 || create.isPending} onClick={() => create.mutate()}>{create.isPending && <Loader2 className="animate-spin" />}Create package</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function PackagesPage() {
  const q = useQuery({ queryKey: KEY, queryFn: () => api.get<Pkg[]>("/admin/packages").then((r) => r.data) });
  return (
    <>
      <PageHeader title="Room & move-in packages" description="Bundles customers can rent in one go, with an optional discount." actions={<NewPackageDialog />} />
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : q.data.length === 0 ? <div className="rounded-xl border bg-card"><EmptyState title="No packages yet" /></div> : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data.map((p) => (
            <li key={p._id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-heading text-lg font-semibold">{p.name}</p><p className="text-xs text-muted-foreground">{humanize(p.kind)}{p.audience ? ` · ${humanize(p.audience)}` : ""} · {formatBps(p.bundleDiscountBps)} off</p></div>
                <StatusBadge status={p.isActive ? "active" : "inactive"} />
              </div>
              <ul className="grid gap-1 text-sm">
                {p.items.map((it, i) => <li key={i} className="flex justify-between gap-2"><span className="truncate">{it.product?.name ?? "Removed product"}</span>{it.product && it.product.status !== "approved" && <StatusBadge status={it.product.status} />}</li>)}
              </ul>
              <div className="mt-auto">
                <ActionButton label={p.isActive ? "Deactivate" : "Activate"} size="sm" variant="outline" method="PATCH" path={`/admin/packages/${p._id}`} body={{ isActive: !p.isActive }} successMessage={p.isActive ? "Package hidden" : "Package live"} invalidate={[KEY]} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
