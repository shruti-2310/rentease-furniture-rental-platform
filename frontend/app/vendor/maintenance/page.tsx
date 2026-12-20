"use client";

import { TicketList } from "@/components/dashboard/ticket-list";

export default function VendorMaintenancePage() {
  return <TicketList base="/vendor/maintenance" staffEndpoint="/vendor/staff" title="Maintenance" description="Service requests from customers renting your products. Assign a technician and keep the customer updated." />;
}
