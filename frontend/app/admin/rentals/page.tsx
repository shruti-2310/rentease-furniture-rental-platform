"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise } from "@/lib/format";

interface RentalRow {
  _id: string;
  rentalNumber: string;
  status: string;
  startDate: string;
  endDate: string;
  monthlyRentPaise: number;
  depositStatus: string;
  product?: { name: string };
  customer?: { name: string };
  vendor?: { businessName: string };
}

const RENTAL_STATUSES = ["pending", "confirmed", "scheduled", "active", "extension_requested", "return_requested", "pickup_scheduled", "inspection_pending", "completed", "cancelled", "disputed"];

export default function AdminRentalsPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Rentals" description="Every rental from booking to deposit settlement." />
      <ResourceList<RentalRow>
        queryKey="admin-rentals"
        endpoint="/admin/rentals"
        search={{ placeholder: "Rental number, e.g. RN-2612-000001" }}
        filters={[{ param: "status", label: "Status", options: RENTAL_STATUSES.map((value) => ({ value })) }]}
        onRowClick={(r) => router.push(`/admin/rentals/${r._id}`)}
        columns={[
          { key: "rental", header: "Rental", cell: (r) => <span><span className="font-medium">{r.product?.name}</span><span className="block text-xs text-muted-foreground">{r.rentalNumber}</span></span> },
          { key: "customer", header: "Customer", cell: (r) => r.customer?.name, hideBelow: "sm" },
          { key: "vendor", header: "Vendor", cell: (r) => r.vendor?.businessName, hideBelow: "lg" },
          { key: "period", header: "Period", cell: (r) => `${formatDate(r.startDate)} → ${formatDate(r.endDate)}`, hideBelow: "md" },
          { key: "rent", header: "Monthly", className: "text-right tabular-nums", cell: (r) => formatPaise(r.monthlyRentPaise), hideBelow: "md" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
