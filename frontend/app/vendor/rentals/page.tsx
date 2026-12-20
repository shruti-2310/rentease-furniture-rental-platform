"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatPaise } from "@/lib/format";

interface RentalRow { _id: string; rentalNumber: string; status: string; startDate: string; endDate: string; monthlyRentPaise: number; product?: { name: string }; customer?: { name: string; phone?: string }; unit?: { serialNumber: string } }

export default function VendorRentalsPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Rentals" description="Your products with customers, sorted by end date." />
      <ResourceList<RentalRow>
        queryKey="vendor-rentals"
        endpoint="/vendor/rentals"
        search={{ placeholder: "Rental number" }}
        filters={[{ param: "status", label: "Status", options: ["pending", "confirmed", "scheduled", "active", "extension_requested", "return_requested", "pickup_scheduled", "inspection_pending", "completed", "cancelled", "disputed"].map((value) => ({ value })) }]}
        onRowClick={(r) => router.push(`/vendor/rentals/${r._id}`)}
        columns={[
          { key: "r", header: "Rental", cell: (r) => <span><span className="font-medium">{r.product?.name}</span><span className="block text-xs text-muted-foreground">{r.rentalNumber} · unit {r.unit?.serialNumber}</span></span> },
          { key: "c", header: "Customer", cell: (r) => <span>{r.customer?.name}<span className="block text-xs text-muted-foreground">{r.customer?.phone}</span></span>, hideBelow: "sm" },
          { key: "p", header: "Period", cell: (r) => `${formatDate(r.startDate)} → ${formatDate(r.endDate)}`, hideBelow: "md" },
          { key: "m", header: "Monthly", className: "text-right tabular-nums", cell: (r) => formatPaise(r.monthlyRentPaise), hideBelow: "lg" },
          { key: "s", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
