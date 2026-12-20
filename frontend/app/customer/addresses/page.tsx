"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPin, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { useAddressFields, formatAddress, type Address } from "@/components/dashboard/address-fields";
import { ActionButton } from "@/components/dashboard/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const KEY = [["my-addresses"]];

export default function AddressesPage() {
  const q = useQuery({ queryKey: ["my-addresses"], queryFn: () => api.get<Address[]>("/addresses").then((r) => r.data) });
  const fields = useAddressFields();

  return (
    <>
      <PageHeader title="Addresses" description="Where we deliver and pick up. We currently serve Ahmedabad and Gandhinagar." actions={<FormDialog title="New address" trigger={<Button size="sm"><Plus /> Add address</Button>} fields={fields} initial={{ label: "Home" }} path="/addresses" successMessage="Address saved" invalidate={KEY} submitLabel="Save" />} />
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : q.data.length === 0 ? <div className="rounded-xl border bg-card"><EmptyState icon={MapPin} title="No saved addresses" /></div> : (
        <ul className="grid gap-4 md:grid-cols-2">
          {q.data.map((a) => (
            <li key={a._id} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
              <p className="flex items-center gap-2 font-medium">{a.label}{a.isDefault && <Badge variant="secondary">Default</Badge>}</p>
              <p className="text-sm">{a.fullName} · {a.phone}</p>
              <p className="text-sm text-muted-foreground">{formatAddress(a)}</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <FormDialog
                  title="Edit address"
                  trigger={<Button size="xs" variant="outline">Edit</Button>}
                  fields={fields.filter((f) => f.name !== "isDefault")}
                  initial={{ label: a.label, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? "", landmark: a.landmark ?? "", postalCode: a.postalCode, city: a.city?._id ?? "", area: a.area?._id ?? "" }}
                  path={`/addresses/${a._id}`}
                  method="PATCH"
                  successMessage="Address updated"
                  invalidate={KEY}
                />
                {!a.isDefault && <ActionButton label="Make default" size="xs" variant="ghost" method="PATCH" path={`/addresses/${a._id}`} body={{ isDefault: true }} successMessage="Default address updated" invalidate={KEY} />}
                <ActionButton label="Delete" size="xs" variant="ghost" method="DELETE" path={`/addresses/${a._id}`} confirm={{ title: "Delete this address?", confirmLabel: "Delete" }} successMessage="Address deleted" invalidate={KEY} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
