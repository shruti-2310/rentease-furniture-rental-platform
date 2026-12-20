"use client";

import { StaffManager } from "@/components/dashboard/staff-manager";

export default function AdminStaffPage() {
  return <StaffManager endpoint="/admin/staff" queryKey="admin-staff" title="Delivery staff" description="Platform staff can be assigned by any vendor. Vendors also manage their own teams." />;
}
