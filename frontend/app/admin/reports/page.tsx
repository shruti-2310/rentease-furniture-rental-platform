"use client";

import { ReportsView } from "@/components/dashboard/reports-view";

export default function AdminReportsPage() {
  return <ReportsView base="/admin/reports" types={["revenue", "rentals", "orders", "payments", "customers", "vendors", "inventory", "maintenance", "returns", "damage-claims", "cities"]} />;
}
