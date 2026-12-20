"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise } from "@/lib/format";

interface Row { _id: string; orderNumber: string; status: string; paymentStatus: string; createdAt: string; deliveryDate: string; itemCount: number; summary: string; pricing: { payableNowPaise: number } }

export default function MyOrdersPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="My orders" description="Track deliveries, payments and refunds." />
      <ResourceList<Row>
        queryKey="my-orders"
        endpoint="/orders"
        onRowClick={(r) => router.push(`/customer/orders/${r._id}`)}
        columns={[
          { key: "o", header: "Order", cell: (r) => <span><span className="font-medium">{r.orderNumber}</span><span className="block text-xs text-muted-foreground">{r.summary}{r.itemCount > 1 ? ` + ${r.itemCount - 1} more` : ""}</span></span> },
          { key: "d", header: "Delivery", cell: (r) => formatDate(r.deliveryDate), hideBelow: "sm" },
          { key: "p", header: "Paid", className: "text-right tabular-nums", cell: (r) => formatPaise(r.pricing.payableNowPaise), hideBelow: "md" },
          { key: "s", header: "Status", cell: (r) => <span className="flex flex-col items-start gap-1"><StatusBadge status={r.status} />{r.paymentStatus === "failed" && <StatusBadge status="failed" label="Payment failed" />}</span> },
        ]}
        empty={{ title: "No orders yet" }}
      />
    </>
  );
}
