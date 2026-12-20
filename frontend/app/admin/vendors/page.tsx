"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { formatBps, formatDate } from "@/lib/format";

export interface VendorRow {
  _id: string;
  businessName: string;
  contactEmail: string;
  status: string;
  commissionBps: number | null;
  ratingAvg: number;
  createdAt: string;
  productCount: number;
  approvedProductCount: number;
  serviceAreas?: Array<{ name: string }>;
  user?: { name: string };
}

export default function VendorsPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Vendors" description="Rental businesses selling on RentEase." />
      <ResourceList<VendorRow>
        queryKey="admin-vendors"
        endpoint="/admin/vendors"
        search={{ placeholder: "Search business, email or GSTIN" }}
        filters={[{ param: "status", label: "Status", options: ["pending", "approved", "rejected", "suspended"].map((value) => ({ value })) }]}
        onRowClick={(r) => router.push(`/admin/vendors/${r._id}`)}
        columns={[
          { key: "name", header: "Vendor", cell: (r) => <span><span className="font-medium">{r.businessName}</span><span className="block text-xs text-muted-foreground">{r.user?.name} · {r.contactEmail}</span></span> },
          { key: "cities", header: "Cities", cell: (r) => r.serviceAreas?.map((c) => c.name).join(", ") || "—", hideBelow: "lg" },
          { key: "products", header: "Live products", cell: (r) => `${r.approvedProductCount} / ${r.productCount}`, hideBelow: "sm" },
          { key: "commission", header: "Commission", cell: (r) => (r.commissionBps === null ? "Default" : formatBps(r.commissionBps)), hideBelow: "md" },
          { key: "since", header: "Applied", cell: (r) => formatDate(r.createdAt), hideBelow: "lg" },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}
