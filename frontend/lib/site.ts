"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { useMe } from "@/hooks/use-auth";
import { locationService } from "@/services/auth";
import { CITY_COOKIE } from "@/lib/catalog-query";

/* ----------------------------------------------------------------------------
 * Types for the public storefront (shapes returned by the API, money in paise)
 * ------------------------------------------------------------------------- */

export interface Img { url: string; alt?: string }

export interface ProductCard {
  _id: string;
  name: string;
  slug: string;
  brand?: string;
  condition?: string;
  images: Img[];
  depositPaise: number;
  minMonthlyPaise: number;
  tenures: number[];
  ratingAvg: number;
  ratingCount: number;
  vendor?: { businessName: string; slug: string };
  category?: { name: string; slug: string };
  availableUnits?: number;
  availability?: "in_stock" | "out_of_stock";
}

export interface Plan { _id: string; tenureMonths: number; monthlyRentPaise: number; discountBps: number; totalRentPaise: number }

export interface ProductDetail extends ProductCard {
  description: string;
  specifications: Array<{ key: string; value: string }>;
  deliveryChargePaise: number;
  installationAvailable: boolean;
  installationChargePaise: number;
  minTenureMonths: number;
  maxTenureMonths: number;
  extensionPolicy?: { allowed: boolean; maxExtensionMonths?: number };
  earlyReturnPolicy?: { allowed: boolean; minMonthsBeforeReturn?: number; feeBps?: number; noticeDays?: number };
  vendor: { _id: string; businessName: string; slug: string; description?: string; ratingAvg?: number; ratingCount?: number };
  category: { _id: string; name: string; slug: string; group: string };
  subcategory?: { _id: string; name: string; slug: string } | null;
  cities: Array<{ _id: string; name: string; slug: string }>;
  plans: Plan[];
  tags?: string[];
}

export interface Category {
  _id: string;
  name: string;
  slug: string;
  group: "furniture" | "appliances" | "essentials";
  description?: string;
  image?: Img;
  productCount: number;
  children?: Category[];
}

export interface PackageCard {
  _id: string;
  name: string;
  slug: string;
  kind: "room" | "move_in";
  audience: string | null;
  description?: string;
  images: Img[];
  itemCount: number;
  bundleDiscountBps: number;
  available: boolean;
  fromMonthlyPaise: number | null;
  tenures: number[];
}

export interface CartLine {
  key: string;
  productId: string;
  name: string;
  slug: string;
  brand: string;
  image: string | null;
  tenureMonths: number;
  quantity: number;
  monthlyRentPaise: number;
  effectiveMonthlyRentPaise: number;
  bundleDiscountPaise: number;
  packageId: string | null;
  packageName: string | null;
  rentPaise: number;
  depositPaise: number;
  deliveryPaise: number;
  installation: boolean;
  installationPaise: number;
  discountPaise: number;
  taxPaise: number;
  payableNowPaise: number;
  errors: string[];
  warnings: string[];
  availableTenures: Array<{ tenureMonths: number; monthlyRentPaise: number }>;
}

export interface Totals {
  rentPaise: number;
  depositPaise: number;
  deliveryPaise: number;
  installationPaise: number;
  discountPaise: number;
  taxPaise: number;
  payableNowPaise: number;
  contractValuePaise: number;
  monthlyRecurringPaise: number;
  taxBps: number;
}

export interface Cart {
  lines: CartLine[];
  totals: Totals;
  coupon: { ok: boolean; code: string; discountPaise: number; message: string } | null;
  hasErrors: boolean;
  city: { _id: string; name: string } | null;
  couponCode: string | null;
  availabilityFrom: string;
  itemCount: number;
}

export const GROUP_LABEL: Record<string, string> = { furniture: "Furniture", appliances: "Appliances", essentials: "Home essentials" };
export const CONDITION_LABEL: Record<string, string> = { new: "New", like_new: "Like new", good: "Good", fair: "Fair" };
export const AUDIENCE_LABEL: Record<string, string> = { student: "Students", professional: "Working professionals", family: "Families", relocation: "Relocating" };

/* ----------------------------------------------------------------------------
 * Delivery city: remembered per browser; mirrored to the cart for customers.
 * ------------------------------------------------------------------------- */

const CITY_KEY = "rentease-city";
const CITY_EVENT = "rentease-city-change";

function readCity(): string | null {
  try {
    return window.localStorage.getItem(CITY_KEY);
  } catch {
    return null;
  }
}
function subscribeCity(cb: () => void) {
  window.addEventListener(CITY_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CITY_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

const noopSubscribe = () => () => {};

/**
 * False on the server and during hydration, true afterwards. The header hydrates in its own
 * Suspense boundary and may fill the shared query cache (session, cart, cities) before the page
 * body hydrates; values derived from that cache wait for this flag so the first client render
 * matches the server HTML.
 */
export function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function useCities() {
  return useQuery({ queryKey: ["cities"], queryFn: locationService.cities, staleTime: 30 * 60_000 });
}

/**
 * The visitor's delivery city id (falls back to the first served city). `ready` turns true once the
 * city list and session are known, so city-dependent lists fetch once instead of without a city first.
 */
export function useCity() {
  const stored = useSyncExternalStore(subscribeCity, readCity, () => null);
  const hydrated = useHydrated();
  const cities = useCities();
  const { data: me, isPending: mePending } = useMe();
  const ready = hydrated && !cities.isPending && !mePending;
  const qc = useQueryClient();
  const list = hydrated ? (cities.data ?? []) : [];
  const id = hydrated ? ((stored && list.some((c) => c._id === stored) ? stored : null) ?? me?.user.preferredCity ?? list[0]?._id ?? null) : null;
  const city = list.find((c) => c._id === id) ?? null;

  // Mirror the resolved city to a cookie so the server renders the first page of lists for it.
  useEffect(() => {
    if (ready && id && !document.cookie.split("; ").includes(`${CITY_COOKIE}=${id}`)) {
      document.cookie = `${CITY_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
    }
  }, [ready, id]);

  const setCity = (cityId: string) => {
    try {
      window.localStorage.setItem(CITY_KEY, cityId);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
    window.dispatchEvent(new Event(CITY_EVENT));
    if (me?.user.role === "customer") {
      api.put("/cart/city", { cityId }).then(() => qc.invalidateQueries({ queryKey: CART_KEY })).catch(() => undefined);
    }
  };
  return { cityId: id, city, cities: list, setCity, ready };
}

/* ----------------------------------------------------------------------------
 * Cart and wishlist (customer accounts only)
 * ------------------------------------------------------------------------- */

export const CART_KEY = ["cart"] as const;
export const WISHLIST_IDS_KEY = ["wishlist-ids"] as const;

export function useIsCustomer() {
  // isPending (not isLoading) is true on the server too; with useHydrated, SSR and hydration render the same branch.
  const hydrated = useHydrated();
  const { data, isPending } = useMe();
  const me = hydrated ? data : undefined;
  return { me, isLoading: !hydrated || isPending, isCustomer: me?.user.role === "customer" };
}

export function useCart() {
  const { isCustomer } = useIsCustomer();
  return useQuery({ queryKey: CART_KEY, queryFn: () => api.get<Cart>("/cart").then((r) => r.data), enabled: isCustomer });
}

/** Sends a guest to sign in, then back to this page. */
export function useSignInRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  return () => {
    const here = `${pathname}${typeof window !== "undefined" ? window.location.search : ""}`;
    router.push(`/login?next=${encodeURIComponent(here)}`);
  };
}

function errorMessage(e: unknown, fallback: string) {
  if (e instanceof ApiClientError) {
    const first = e.details && Object.values(e.details)[0]?.[0];
    return first ?? e.message;
  }
  return fallback;
}

export function useAddToCart() {
  const qc = useQueryClient();
  const router = useRouter();
  const { me, isCustomer } = useIsCustomer();
  const signIn = useSignInRedirect();
  const m = useMutation({
    mutationFn: (body: { productId: string; tenureMonths: number; quantity?: number; installation?: boolean }) => api.post("/cart/items", body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: CART_KEY });
      toast.success("Added to cart", { action: { label: "View cart", onClick: () => router.push("/cart") } });
    },
    onError: (e) => toast.error(errorMessage(e, "Could not add to cart")),
  });
  const add = (body: { productId: string; tenureMonths: number; quantity?: number; installation?: boolean }) => {
    if (!me) return signIn();
    if (!isCustomer) return toast.info("Renting needs a customer account. You're signed in as staff or a vendor.");
    m.mutate(body);
  };
  return { add, isPending: m.isPending };
}

export function useWishlist() {
  const qc = useQueryClient();
  const { me, isCustomer } = useIsCustomer();
  const signIn = useSignInRedirect();
  const ids = useQuery({ queryKey: WISHLIST_IDS_KEY, queryFn: () => api.get<string[]>("/wishlist/ids").then((r) => r.data), enabled: isCustomer });
  const set = new Set(ids.data ?? []);
  const m = useMutation({
    mutationFn: ({ productId, saved }: { productId: string; saved: boolean }) => (saved ? api.delete(`/wishlist/${productId}`) : api.post("/wishlist", { productId })),
    onMutate: async ({ productId, saved }) => {
      await qc.cancelQueries({ queryKey: WISHLIST_IDS_KEY });
      const prev = qc.getQueryData<string[]>(WISHLIST_IDS_KEY);
      qc.setQueryData<string[]>(WISHLIST_IDS_KEY, (old = []) => (saved ? old.filter((x) => x !== productId) : [...old, productId]));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(WISHLIST_IDS_KEY, ctx?.prev);
      toast.error(errorMessage(e, "Could not update your wishlist"));
    },
    onSuccess: (_r, { saved }) => toast.success(saved ? "Removed from wishlist" : "Saved to wishlist"),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: WISHLIST_IDS_KEY });
      qc.invalidateQueries({ queryKey: ["my-wishlist"] });
    },
  });
  const toggle = (productId: string) => {
    if (!me) return signIn();
    if (!isCustomer) return toast.info("Wishlists are for customer accounts.");
    m.mutate({ productId, saved: set.has(productId) });
  };
  return { has: (id: string) => set.has(id), toggle };
}

export function tenureLabel(m: number) {
  return m >= 12 && m % 12 === 0 ? `${m / 12} year${m > 12 ? "s" : ""}` : `${m} months`;
}
