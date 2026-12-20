"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "./page-header";
import { StatusBadge } from "./status-badge";
import { EmptyState, ErrorState } from "./states";
import { ActionButton } from "./action-button";
import { FormDialog } from "./form-dialog";
import { Button } from "@/components/ui/button";

export interface StaffRow {
  _id: string;
  status: string;
  vehicleNumber?: string;
  openTasks: number;
  vendor?: { businessName: string } | null;
  user: { _id: string; name: string; email: string; phone?: string; status: string; lastLoginAt?: string };
}

export const STAFF_FIELDS = [
  { name: "name", label: "Full name", type: "text" as const, required: true },
  { name: "phone", label: "Mobile", type: "tel" as const, required: true },
  { name: "email", label: "Email (used to sign in)", type: "email" as const, required: true, full: true },
  { name: "password", label: "Temporary password", type: "password" as const, required: true, hint: "Share it with them privately; they can change it after signing in." },
  { name: "vehicleNumber", label: "Vehicle number", type: "text" as const },
];

/** Staff list used by admins (platform staff) and vendors (their own team). */
export function StaffManager({ endpoint, queryKey, title, description }: { endpoint: string; queryKey: string; title: string; description: string }) {
  const q = useQuery({ queryKey: [queryKey], queryFn: () => api.get<StaffRow[]>(endpoint).then((r) => r.data) });
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={<FormDialog title="Add a staff member" trigger={<Button size="sm"><Plus /> Add staff</Button>} fields={STAFF_FIELDS} path={endpoint} successMessage="Staff member added" invalidate={[[queryKey]]} submitLabel="Add" />}
      />
      <div className="overflow-hidden rounded-xl border bg-card">
        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="p-6 text-sm text-muted-foreground">Loading…</p> : q.data.length === 0 ? (
          <EmptyState title="No staff yet" description="Add delivery and technician staff to assign deliveries, pickups and repairs." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><th className="px-3 py-2.5 font-medium">Name</th><th className="hidden px-3 py-2.5 font-medium md:table-cell">Team</th><th className="hidden px-3 py-2.5 font-medium sm:table-cell">Open tasks</th><th className="hidden px-3 py-2.5 font-medium lg:table-cell">Last sign-in</th><th className="px-3 py-2.5 font-medium">Status</th><th /></tr></thead>
              <tbody>
                {q.data.map((s) => (
                  <tr key={s._id} className="border-b last:border-0">
                    <td className="px-3 py-2.5"><span className="font-medium">{s.user.name}</span><span className="block text-xs text-muted-foreground">{s.user.phone} · {s.user.email}{s.vehicleNumber ? ` · ${s.vehicleNumber}` : ""}</span></td>
                    <td className="hidden px-3 py-2.5 md:table-cell">{s.vendor?.businessName ?? "Platform (all vendors)"}</td>
                    <td className="hidden px-3 py-2.5 sm:table-cell">{s.openTasks}</td>
                    <td className="hidden px-3 py-2.5 lg:table-cell">{formatDateTime(s.user.lastLoginAt)}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={s.status} /></td>
                    <td className="px-3 py-2.5 text-right">
                      {s.status === "inactive" ? (
                        <ActionButton label="Reactivate" size="xs" variant="outline" method="PATCH" path={`${endpoint}/${s._id}`} body={{ status: "available" }} successMessage="Staff member reactivated" invalidate={[[queryKey]]} />
                      ) : (
                        <ActionButton label="Deactivate" size="xs" variant="ghost" method="PATCH" path={`${endpoint}/${s._id}`} body={{ status: "inactive" }} confirm={{ title: `Deactivate ${s.user.name}?`, description: "They can no longer sign in. Reassign their open tasks first." }} successMessage="Staff member deactivated" invalidate={[[queryKey]]} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
