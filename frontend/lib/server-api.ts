import { cookies, headers } from "next/headers";
import type { ApiMeta } from "@/lib/api";
import { CITY_COOKIE } from "@/lib/catalog-query";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:5000";

/**
 * Server-side GET against the API, used to render the first page of public lists into the HTML
 * so the largest paint does not wait for hydration. Returns null on any failure; the client
 * then fetches as usual. The visitor's IP is forwarded so the API rate limit stays per visitor.
 */
export async function serverGet<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<{ data: T; meta?: ApiMeta } | null> {
  try {
    const url = new URL(`/api/v1${path}`, BACKEND_URL);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const ip = (await headers()).get("x-forwarded-for")?.split(",").pop()?.trim();
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(2500), headers: ip ? { "x-forwarded-for": ip } : undefined });
    if (!res.ok) return null;
    const json = await res.json();
    return { data: json.data as T, meta: json.meta };
  } catch {
    return null;
  }
}

/** The city the client will pick for a visitor without a session: their saved choice, else the first served city. */
export async function serverCityId(): Promise<string | null> {
  const stored = (await cookies()).get(CITY_COOKIE)?.value;
  const cities = await serverGet<Array<{ _id: string }>>("/service-areas/cities");
  if (!cities) return null;
  return (stored && cities.data.some((c) => c._id === stored) ? stored : null) ?? cities.data[0]?._id ?? null;
}
