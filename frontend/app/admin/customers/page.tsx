"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatNumber } from "@/lib/format";

interface CustomerRow {
  _id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: string;
  rentals: number;
  activeRentals: number;
}

export default function CustomersPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Customers" description="Everyone renting on RentEase." />
      <ResourceList<CustomerRow>
        queryKey="admin-customers"
        endpoint="/admin/customers"
        search={{ placeholder: "Search name, email or phone" }}
        filters={[{ param: "status", label: "Status", options: [{ value: "active" }, { value: "suspended" }] }]}
        onRowClick={(r) => router.push(`/admin/customers/${r._id}`)}
        columns={[
          { key: "name", header: "Customer", cell: (r) => <span><span className="font-medium">{r.name}</span><span className="block text-xs text-muted-foreground">{r.email}</span></span> },
          { key: "phone", header: "Mobile", cell: (r) => r.phone ?? "—", hideBelow: "md" },
          { key: "rentals", header: "Rentals", cell: (r) => `${formatNumber(r.activeRentals)} active / ${formatNumber(r.rentals)}`, hideBelow: "sm" },
          { key: "joined", header: "Joined", cell: (r) => formatDate(r.createdAt), hideBelow: "lg" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
        empty={{ title: "No customers match" }}
      />
    </>
  );
}
