"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatDate, formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { RentalDetail, type RentalDetailData } from "@/components/dashboard/rental-detail";
import { Skeleton } from "@/components/ui/skeleton";

export default function VendorRentalPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["vendor-rental", id], queryFn: () => api.get<RentalDetailData>(`/vendor/rentals/${id}`).then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96 rounded-xl" />;
  const r = q.data;
  const ext = r.extensions.find((x) => x.status === "pending");
  const ret = r.returns.find((x) => x.status === "requested");
  const keys = [["vendor-rental", id], ["vendor-dashboard"]];
  return (
    <>
      <PageHeader title={`Rental ${r.rentalNumber}`} />
      <RentalDetail
        r={r}
        actions={
          <>
            {ext && (
              <>
                <ActionButton label={`Approve +${ext.requestedMonths} months`} size="sm" path={`/vendor/extensions/${ext._id}/approve`} confirm={{ title: "Approve extension?", description: `New end date ${formatDate(ext.newEndDate)} at ${formatPaise(ext.monthlyRentPaise)}/month. Availability is re-checked now.` }} successMessage="Extension approved" invalidate={keys} />
                <ActionButton label="Decline extension" size="sm" variant="outline" path={`/vendor/extensions/${ext._id}/reject`} reason="required" confirm={{ title: "Decline extension?", confirmLabel: "Decline" }} successMessage="Extension declined" invalidate={keys} />
              </>
            )}
            {ret && (
              <>
                <ActionButton label="Confirm return" size="sm" path={`/vendor/returns/${ret._id}/confirm`} confirm={{ title: "Confirm the return?", description: `Pickup requested for ${formatDate(ret.preferredPickupDate)}. A pickup task is created for you to schedule.` }} successMessage="Return confirmed. Schedule the pickup next." invalidate={keys} />
                <ActionButton label="Decline return" size="sm" variant="outline" path={`/vendor/returns/${ret._id}/reject`} reason="required" confirm={{ title: "Decline the return request?", confirmLabel: "Decline" }} successMessage="Return declined" invalidate={keys} />
              </>
            )}
          </>
        }
      />
    </>
  );
}
