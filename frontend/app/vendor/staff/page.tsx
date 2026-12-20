"use client";

import { StaffManager } from "@/components/dashboard/staff-manager";

export default function VendorStaffPage() {
  return <StaffManager endpoint="/vendor/staff" queryKey="vendor-staff" title="Delivery team" description="Your delivery and technician staff. Platform staff can also be assigned to your tasks." />;
}
