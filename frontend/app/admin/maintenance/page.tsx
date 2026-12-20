"use client";

import { TicketList } from "@/components/dashboard/ticket-list";

export default function AdminMaintenancePage() {
  return <TicketList base="/admin/maintenance" staffEndpoint="/admin/staff" title="Maintenance" description="Service tickets across all vendors." />;
}
