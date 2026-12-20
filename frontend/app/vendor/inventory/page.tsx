"use client";

import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatNumber, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList, useUrlParam } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { ActionButton } from "@/components/dashboard/action-button";
import { KpiCard, KpiGrid } from "@/components/dashboard/kpi-card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

interface Unit { _id: string; serialNumber: string; status: string; condition: string; notes?: string; product?: { _id: string; name: string }; upcoming: Array<{ _id: string; kind: string; start: string; end: string }> }
interface Summary { total: number; available: number; reserved: number; rented: number; inspection: number; maintenance: number; damaged: number; unavailable: number }
interface ProductOpt { _id: string; name: string }

const ALL = "__all__";

export default function VendorInventoryPage() {
  const params = useSearchParams();
  const product = params.get("product") ?? "";
  const [, setProduct] = useUrlParam("product");
  const products = useQuery({ queryKey: ["vendor-product-options"], queryFn: () => api.get<ProductOpt[]>("/vendor/products", { limit: 100 }).then((r) => r.data) });
  const summary = useQuery({ queryKey: ["vendor-inventory-summary", product], queryFn: () => api.get<Summary>("/vendor/inventory/summary", { product: product || undefined }).then((r) => r.data) });
  const s = summary.data;
  const keys = [["vendor-inventory"], ["vendor-inventory-summary"], ["vendor-dashboard"]];

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Inventory"
        description="Every physical unit is tracked so the same item is never booked twice. Reserved, rented and in-inspection states are set by bookings and returns."
        actions={
          <FormDialog
            title="Add units"
            description="Serial numbers are generated as PREFIX-0001, PREFIX-0002…"
            trigger={<Button size="sm"><Plus /> Add units</Button>}
            fields={[
              { name: "product", label: "Product", type: "select", required: true, full: true, options: (products.data ?? []).map((p) => ({ value: p._id, label: p.name })) },
              { name: "count", label: "How many", type: "number", min: 1, max: 200, required: true },
              { name: "prefix", label: "Serial prefix", type: "text", required: true, placeholder: "BED", hint: "2–12 letters/numbers" },
              { name: "condition", label: "Condition", type: "select", required: true, options: [["new", "New"], ["like_new", "Like new"], ["good", "Good"], ["fair", "Fair"]].map(([value, label]) => ({ value, label })) },
            ]}
            initial={{ product, count: "1", condition: "new" }}
            transform={(b) => ({ ...b, prefix: String(b.prefix ?? "").toUpperCase() })}
            path="/vendor/inventory"
            submitLabel="Add"
            successMessage="Units added"
            invalidate={keys}
          />
        }
      />
      <Select value={product || ALL} onValueChange={(v) => setProduct(v === ALL ? null : v)}>
        <SelectTrigger className="w-full sm:w-80" aria-label="Product"><SelectValue placeholder="All products" /></SelectTrigger>
        <SelectContent><SelectItem value={ALL}>All products</SelectItem>{products.data?.map((p) => <SelectItem key={p._id} value={p._id}>{p.name}</SelectItem>)}</SelectContent>
      </Select>
      {s && (
        <KpiGrid className="grid-cols-2 sm:grid-cols-4 xl:grid-cols-8">
          {(["total", "available", "reserved", "rented", "inspection", "maintenance", "damaged", "unavailable"] as const).map((k) => (
            <KpiCard key={k} label={k === "unavailable" ? "Retired" : humanize(k)} value={formatNumber(s[k])} attention={(k === "damaged" || k === "inspection") && s[k] > 0} />
          ))}
        </KpiGrid>
      )}
      <ResourceList<Unit>
        queryKey="vendor-inventory"
        endpoint="/vendor/inventory"
        baseQuery={product ? { product } : {}}
        search={{ placeholder: "Search serial number" }}
        filters={[{ param: "status", label: "Status", options: ["available", "reserved", "rented", "inspection", "maintenance", "damaged", "retired"].map((value) => ({ value })) }]}
        columns={[
          { key: "serial", header: "Unit", cell: (r) => <span><span className="font-mono text-xs font-medium">{r.serialNumber}</span><span className="block text-xs text-muted-foreground">{r.product?.name}</span></span> },
          { key: "cond", header: "Condition", cell: (r) => humanize(r.condition), hideBelow: "md" },
          { key: "next", header: "Bookings", cell: (r) => (r.upcoming.length ? <ul className="text-xs">{r.upcoming.map((u) => <li key={u._id}>{humanize(u.kind)}: {formatDate(u.start)} → {formatDate(u.end)}</li>)}</ul> : <span className="text-xs text-muted-foreground">Free</span>), hideBelow: "sm" },
          { key: "status", header: "Status", cell: (r) => <span><StatusBadge status={r.status} />{r.notes && <span className="block max-w-40 truncate text-xs text-muted-foreground">{r.notes}</span>}</span> },
          {
            key: "a",
            header: "",
            className: "text-right",
            cell: (r) => (
              <div className="flex justify-end gap-1">
                <FormDialog
                  title={`Block ${r.serialNumber}`}
                  description="Makes the unit unavailable for these dates (e.g. workshop repair). Fails if the unit is already booked then."
                  trigger={<Button size="xs" variant="ghost">Block dates</Button>}
                  fields={[
                    { name: "start", label: "From", type: "date", required: true },
                    { name: "end", label: "Until (exclusive)", type: "date", required: true },
                    { name: "note", label: "Note", type: "text", full: true },
                  ]}
                  transform={(b) => ({ ...b, kind: "maintenance" })}
                  path={`/vendor/inventory/${r._id}/blocks`}
                  submitLabel="Block"
                  successMessage="Dates blocked"
                  invalidate={keys}
                />
                {!["rented", "inspection", "reserved"].includes(r.status) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="xs" variant="outline">Set status</Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Physical status</DropdownMenuLabel>
                      {["available", "maintenance", "damaged", "retired"].filter((x) => x !== r.status).map((x) => (
                        <DropdownMenuItem key={x} asChild onSelect={(e) => e.preventDefault()}>
                          <ActionButton label={humanize(x)} size="xs" variant="ghost" method="PATCH" path={`/vendor/inventory/${r._id}`} body={{ status: x }} confirm={x === "retired" ? { title: `Retire ${r.serialNumber}?`, description: "Retired units can never be booked again." } : undefined} successMessage={`Unit marked ${humanize(x).toLowerCase()}`} invalidate={keys} />
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            ),
          },
        ]}
        empty={{ title: "No units yet", description: "Add units for your products so customers can book them." }}
      />
    </div>
  );
}
