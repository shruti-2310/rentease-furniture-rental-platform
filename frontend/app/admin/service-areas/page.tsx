"use client";

import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { FormDialog, type FieldDef } from "@/components/dashboard/form-dialog";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { Button } from "@/components/ui/button";

interface Area {
  _id: string;
  name: string;
  type: "country" | "state" | "city" | "area";
  parent: string | null;
  postalCodes: string[];
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryChargePaise: number | null;
  isActive: boolean;
}

const KEY = [["admin-areas"]];
const CHILD: Record<string, Area["type"] | null> = { country: "state", state: "city", city: "area", area: null };

const editFields: FieldDef[] = [
  { name: "name", label: "Name", type: "text", required: true },
  { name: "deliveryChargePaise", label: "Delivery charge override", type: "money", hint: "Empty = each product's own charge" },
  { name: "postalCodes", label: "PIN codes", type: "text", hint: "Comma separated, e.g. 380015, 380054", full: true },
  { name: "deliveryAvailable", label: "Deliveries available", type: "checkbox" },
  { name: "pickupAvailable", label: "Pickups available", type: "checkbox" },
  { name: "isActive", label: "Active (shown to customers)", type: "checkbox" },
];
const toPins = (b: Record<string, unknown>) => ({
  ...b,
  postalCodes: typeof b.postalCodes === "string" ? b.postalCodes.split(",").map((s) => s.trim()).filter(Boolean) : [],
  deliveryChargePaise: b.deliveryChargePaise ?? null,
});

function AreaNode({ a, all, depth }: { a: Area; all: Area[]; depth: number }) {
  const children = all.filter((c) => c.parent === a._id);
  const childType = CHILD[a.type];
  return (
    <li>
      <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-2 hover:bg-accent/40" style={{ marginLeft: depth * 20 }}>
        <span className={depth < 2 ? "font-medium" : "text-sm"}>{a.name}</span>
        <span className="text-xs text-muted-foreground capitalize">{a.type}</span>
        {!a.isActive && <StatusBadge status="inactive" />}
        {a.type !== "country" && a.type !== "state" && !a.deliveryAvailable && <StatusBadge status="suspended" label="Delivery paused" />}
        {a.deliveryChargePaise !== null && <span className="text-xs text-muted-foreground">Delivery {formatPaise(a.deliveryChargePaise)}</span>}
        {a.postalCodes.length > 0 && <span className="hidden text-xs text-muted-foreground md:inline">PIN {a.postalCodes.slice(0, 3).join(", ")}{a.postalCodes.length > 3 ? "…" : ""}</span>}
        <div className="ml-auto flex gap-1">
          <FormDialog
            title={`Edit ${a.name}`}
            trigger={<Button size="icon-sm" variant="ghost" aria-label={`Edit ${a.name}`}><Pencil /></Button>}
            fields={editFields}
            initial={{ name: a.name, deliveryChargePaise: a.deliveryChargePaise === null ? "" : String(a.deliveryChargePaise / 100), postalCodes: a.postalCodes.join(", "), deliveryAvailable: a.deliveryAvailable, pickupAvailable: a.pickupAvailable, isActive: a.isActive }}
            path={`/service-areas/${a._id}`}
            method="PATCH"
            transform={toPins}
            successMessage="Area updated"
            invalidate={KEY}
          />
          {childType && (
            <FormDialog
              title={`Add ${childType} in ${a.name}`}
              trigger={<Button size="xs" variant="ghost"><Plus /> {childType}</Button>}
              fields={editFields.filter((f) => f.name !== "isActive")}
              initial={{ deliveryAvailable: true, pickupAvailable: true }}
              path="/service-areas"
              transform={(b) => ({ ...toPins(b), type: childType, parent: a._id, isActive: true })}
              successMessage={`${childType[0].toUpperCase()}${childType.slice(1)} added`}
              invalidate={KEY}
              submitLabel="Add"
            />
          )}
        </div>
      </div>
      {children.length > 0 && <ul>{children.map((c) => <AreaNode key={c._id} a={c} all={all} depth={depth + 1} />)}</ul>}
    </li>
  );
}

export default function ServiceAreasPage() {
  const q = useQuery({ queryKey: ["admin-areas"], queryFn: () => api.get<Area[]>("/service-areas/admin/all").then((r) => r.data) });
  return (
    <>
      <PageHeader title="Service areas" description="Country → state → city → area. Vendors choose the cities they cover; area overrides apply to delivery charges." />
      <div className="rounded-xl border bg-card p-3">
        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="p-3 text-sm text-muted-foreground">Loading…</p> : (
          <ul>{q.data.filter((a) => a.type === "country").map((a) => <AreaNode key={a._id} a={a} all={q.data} depth={0} />)}</ul>
        )}
      </div>
    </>
  );
}
