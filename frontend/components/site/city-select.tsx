"use client";

import { MapPin } from "lucide-react";
import { useCity } from "@/lib/site";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** Delivery city picker. Prices, delivery charges and availability depend on it. */
export function CitySelect({ className }: { className?: string }) {
  const { cityId, cities, setCity } = useCity();
  return (
    <Select value={cityId ?? ""} onValueChange={setCity}>
      <SelectTrigger size="sm" className={cn("gap-1.5 border-none bg-transparent px-2 shadow-none", className)} aria-label="Delivery city">
        <MapPin className="size-4 text-primary" aria-hidden />
        <SelectValue placeholder="Choose city" />
      </SelectTrigger>
      <SelectContent>
        {cities.map((c) => (
          <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
