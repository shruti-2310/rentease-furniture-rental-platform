import type { ApiMeta } from "@/lib/api";
import type { ProductCard } from "@/lib/site";

/** Shared by the products page (server) and the catalog view (client) so both build the same query. */
export const CATALOG_FILTER_KEYS = ["q", "group", "category", "brand", "condition", "minPrice", "maxPrice", "tenure", "availability"];

/** Cookie mirror of the visitor's chosen city, so the server can render the first page for it. */
export const CITY_COOKIE = "rentease-city";

export interface CatalogResult { items: ProductCard[]; facets: { brands: Array<{ name: string; count: number }>; priceRange: { min: number; max: number } | null } }

/** First page rendered on the server; `key` says which query and city it answers. */
export interface CatalogInitial { key: string; result: { data: CatalogResult; meta?: ApiMeta } }

export function catalogQuery(get: (k: string) => string) {
  return Object.fromEntries([...CATALOG_FILTER_KEYS, "sort"].map((k) => [k, get(k) || undefined])) as Record<string, string | undefined>;
}

export function catalogKey(query: Record<string, string | undefined>, cityId: string | null, page: number) {
  return JSON.stringify([query, cityId, page]);
}

/** Data a server page fetched for the first render; `key` says which query (and city) it answers. */
export interface ServerSeed<T> { key: string; data: T }

export const packagesKey = (kind: string, audience: string, cityId: string | null) => JSON.stringify(["packages", kind, audience, cityId]);
export const packageKey = (slug: string, cityId: string | null) => JSON.stringify(["package", slug, cityId]);
export const vendorProductsKey = (slug: string, cityId: string | null) => JSON.stringify(["vendor-products", slug, cityId]);
