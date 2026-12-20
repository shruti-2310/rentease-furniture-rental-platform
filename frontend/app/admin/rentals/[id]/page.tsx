"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { RentalDetail, type RentalDetailData } from "@/components/dashboard/rental-detail";
import { Skeleton } from "@/components/ui/skeleton";

export default function AdminRentalPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["admin-rental", id], queryFn: () => api.get<RentalDetailData>(`/admin/rentals/${id}`).then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96 rounded-xl" />;
  const r = q.data;
  const pendingExt = r.extensions.find((x) => x.status === "pending");
  const keys = [["admin-rental", id]];
  return (
    <>
      <PageHeader title={`Rental ${r.rentalNumber}`} />
      <RentalDetail
        r={r}
        actions={
          pendingExt && (
            <>
              <ActionButton label="Approve extension" size="sm" path={`/admin/extensions/${pendingExt._id}/approve`} confirm={{ title: "Approve the extension?", description: "Admin override: normally the vendor decides." }} successMessage="Extension approved" invalidate={keys} />
              <ActionButton label="Reject extension" size="sm" variant="outline" path={`/admin/extensions/${pendingExt._id}/reject`} reason="required" confirm={{ title: "Reject the extension?", confirmLabel: "Reject" }} successMessage="Extension rejected" invalidate={keys} />
            </>
          )
        }
      />
    </>
  );
}
