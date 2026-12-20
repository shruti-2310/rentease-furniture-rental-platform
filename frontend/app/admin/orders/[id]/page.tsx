"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { OrderDetail, type OrderDetailData } from "@/components/dashboard/order-detail";
import { Skeleton } from "@/components/ui/skeleton";

export default function AdminOrderPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["admin-order", id], queryFn: () => api.get<OrderDetailData & { customer: string }>(`/admin/orders/${id}`).then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96 rounded-xl" />;
  const o = q.data;
  const cancellable = ["pending_payment", "placed", "confirmed", "partially_confirmed"].includes(o.status);
  return (
    <>
      <PageHeader title={`Order ${o.orderNumber}`} />
      <OrderDetail
        o={o}
        rentalHref={(rid) => `/admin/rentals/${rid}`}
        actions={
          cancellable && (
            <ActionButton
              label="Cancel order"
              variant="destructive"
              path={`/admin/orders/${o._id}/cancel`}
              reason="required"
              confirm={{ title: `Cancel ${o.orderNumber}?`, description: "Units and the delivery slot are released and the customer is refunded according to the cancellation policy.", confirmLabel: "Cancel order" }}
              successMessage="Order cancelled"
              invalidate={[["admin-order", id], ["admin-orders"]]}
            />
          )
        }
      />
    </>
  );
}
