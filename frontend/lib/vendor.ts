/** Vendor business profile options. Keep in sync with VENDOR_BUSINESS_TYPES / VENDOR_SERVICES in the API. */
export const BUSINESS_TYPES = [
  { value: "furniture", label: "Furniture", hint: "Beds, sofas, tables, storage" },
  { value: "appliances", label: "Appliances", hint: "Fridges, washers, TVs, ACs" },
  { value: "both", label: "Furniture & appliances", hint: "A bit of everything" },
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number]["value"];

export const VENDOR_SERVICES = [
  { value: "installation", label: "Installation" },
  { value: "assembly", label: "Furniture assembly" },
  { value: "repair", label: "Repair & servicing" },
  { value: "relocation", label: "Relocation help" },
  { value: "cleaning", label: "Cleaning & sanitising" },
] as const;
export type VendorService = (typeof VENDOR_SERVICES)[number]["value"];

export const BUSINESS_TYPE_LABEL: Record<string, string> = Object.fromEntries(BUSINESS_TYPES.map((t) => [t.value, t.label]));
export const SERVICE_LABEL: Record<string, string> = Object.fromEntries(VENDOR_SERVICES.map((s) => [s.value, s.label]));
