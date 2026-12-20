"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { FieldDef } from "./form-dialog";

export interface Address { _id: string; label: string; fullName: string; phone: string; line1: string; line2?: string; landmark?: string; postalCode: string; isDefault: boolean; city?: { _id: string; name: string }; area?: { _id: string; name: string } | null }
interface Area { _id: string; name: string; type: string; parent: string }

export const ADDRESSES_KEY = ["my-addresses"] as const;

export function formatAddress(a: Address) {
  return [a.line1, a.line2, a.landmark, a.area?.name, a.city?.name, a.postalCode].filter(Boolean).join(", ");
}

/** Form fields for a delivery address, with the served cities and areas as options. */
export function useAddressFields(): FieldDef[] {
  const areas = useQuery({ queryKey: ["service-areas-all"], queryFn: () => api.get<Area[]>("/service-areas").then((r) => r.data), staleTime: 10 * 60_000 });
  const cities = (areas.data ?? []).filter((a) => a.type === "city");
  return [
    { name: "label", label: "Label", type: "text", placeholder: "Home, Office…" },
    { name: "fullName", label: "Receiver's name", type: "text", required: true },
    { name: "phone", label: "Mobile", type: "tel", required: true },
    { name: "line1", label: "Flat / house, building", type: "text", required: true, full: true },
    { name: "line2", label: "Street", type: "text", full: true },
    { name: "landmark", label: "Landmark", type: "text" },
    { name: "postalCode", label: "PIN code", type: "text", required: true },
    { name: "city", label: "City", type: "select", required: true, options: cities.map((c) => ({ value: c._id, label: c.name })) },
    {
      name: "area",
      label: "Area",
      type: "select",
      options: (areas.data ?? []).filter((a) => a.type === "area").map((a) => ({ value: a._id, label: `${a.name}, ${cities.find((c) => c._id === a.parent)?.name ?? ""}` })),
      hint: "Must be in the chosen city",
    },
    { name: "isDefault", label: "Use as my default address", type: "checkbox" },
  ];
}
