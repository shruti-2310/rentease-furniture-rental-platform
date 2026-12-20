"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise } from "@/lib/format";

interface OrderRow {
  _id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
  deliveryDate: string;
  pricing: { payableNowPaise: number };
  address?: { cityName: string };
  customer?: { name: string; email: string };
  vendors?: Array<{ businessName: string }>;
}

export default function AdminOrdersPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Orders" description="Every order on the platform. Open one for items, payments and refunds." />
      <ResourceList<OrderRow>
        queryKey="admin-orders"
        endpoint="/admin/orders"
        search={{ placeholder: "Order number, e.g. RE-2612-000010" }}
        filters={[{ param: "status", label: "Status", options: ["pending_payment", "placed", "confirmed", "partially_confirmed", "scheduled", "delivered", "completed", "cancelled"].map((value) => ({ value })) }]}
        onRowClick={(r) => router.push(`/admin/orders/${r._id}`)}
        columns={[
          { key: "order", header: "Order", cell: (r) => <span><span className="font-medium">{r.orderNumber}</span><span className="block text-xs text-muted-foreground">{formatDate(r.createdAt)}</span></span> },
          { key: "customer", header: "Customer", cell: (r) => <span>{r.customer?.name}<span className="block text-xs text-muted-foreground">{r.address?.cityName}</span></span>, hideBelow: "sm" },
          { key: "vendors", header: "Vendors", cell: (r) => r.vendors?.map((v) => v.businessName).join(", "), hideBelow: "lg" },
          { key: "delivery", header: "Delivery", cell: (r) => formatDate(r.deliveryDate), hideBelow: "md" },
          { key: "amount", header: "Paid", className: "text-right tabular-nums", cell: (r) => formatPaise(r.pricing.payableNowPaise), hideBelow: "sm" },
          { key: "status", header: "Status", cell: (r) => <span className="flex flex-col items-start gap-1"><StatusBadge status={r.status} />{r.paymentStatus !== "successful" && <StatusBadge status={r.paymentStatus} />}</span> },
        ]}
      />
    </>
  );
}
