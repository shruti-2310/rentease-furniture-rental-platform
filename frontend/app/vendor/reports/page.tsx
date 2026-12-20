"use client";

import { ReportsView } from "@/components/dashboard/reports-view";

export default function VendorReportsPage() {
  return <ReportsView base="/vendor/reports" types={["revenue", "rentals", "orders", "inventory", "maintenance", "returns", "damage-claims", "cities"]} />;
}
