"use client";

import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { OrderDetail, type OrderDetailData } from "@/components/dashboard/order-detail";
import { MockPayButton } from "@/components/dashboard/mock-pay";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface CancelQuote { allowed: boolean; feePaise: number; refundPaise: number; reason: string }

export default function MyOrderPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ["my-order", id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<OrderDetailData>(`/orders/${id}`).then((r) => r.data) });
  const cancel = useQuery({ queryKey: ["cancel-quote", id], queryFn: () => api.get<CancelQuote>(`/orders/${id}/cancellation`).then((r) => r.data), enabled: Boolean(q.data && ["pending_payment", "placed", "confirmed", "partially_confirmed"].includes(q.data.status)) });
  const retry = useMutation({
    mutationFn: () => api.post(`/orders/${id}/pay`),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : "Could not start payment"),
  });

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  if (!o) return <Skeleton className="h-96 rounded-xl" />;
  const openPayment = o.payments.find((p) => ["pending", "processing"].includes(p.status));
  const c = cancel.data;

  return (
    <>
      <PageHeader title={`Order ${o.orderNumber}`} />
      {o.status === "pending_payment" && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm"><span className="font-medium">Payment pending.</span> Your items are held for a short time; unpaid orders are cancelled automatically.</p>
          {openPayment ? (
            <MockPayButton paymentId={openPayment._id} amountPaise={openPayment.amountPaise} invalidate={[key, ["my-orders"]]} />
          ) : (
            <Button size="sm" disabled={retry.isPending} onClick={() => retry.mutate()}>{retry.isPending && <Loader2 className="animate-spin" />}Try payment again</Button>
          )}
        </div>
      )}
      <OrderDetail
        o={o}
        rentalHref={(rid) => `/customer/rentals/${rid}`}
        actions={
          c?.allowed && (
            <ActionButton
              label="Cancel order"
              variant="outline"
              path={`/orders/${o._id}/cancel`}
              reason="required"
              confirm={{ title: "Cancel this order?", description: `${c.reason}. ${c.refundPaise ? `Refund: ${formatPaise(c.refundPaise)}${c.feePaise ? ` (fee ${formatPaise(c.feePaise)})` : ""}.` : ""}`, confirmLabel: "Cancel order" }}
              successMessage="Order cancelled"
              invalidate={[key, ["my-orders"], ["customer-dashboard"]]}
            />
          )
        }
      />
    </>
  );
}
