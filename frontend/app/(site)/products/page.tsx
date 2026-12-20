import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSpinner } from "@/components/site/page-spinner";
import { CatalogView } from "@/components/site/catalog-view";
import { catalogKey, catalogQuery, type CatalogResult } from "@/lib/catalog-query";
import { serverCityId, serverGet } from "@/lib/server-api";

export const metadata: Metadata = {
  title: "Rent furniture and appliances",
  description: "Browse beds, sofas, ACs, refrigerators and more on flexible monthly rental plans.",
};

/** Renders the first page of results into the HTML, so product photos paint before the app hydrates. */
async function CatalogBody({ searchParams }: { searchParams: PageProps<"/products">["searchParams"] }) {
  const sp = await searchParams;
  const get = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const query = catalogQuery(get);
  const page = Number(get("page")) || 1;
  const cityId = await serverCityId();
  const result = cityId ? await serverGet<CatalogResult>("/products", { ...query, city: cityId, page, limit: 24 }) : null;
  return <CatalogView initial={result ? { key: catalogKey(query, cityId, page), result } : null} />;
}

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <Suspense fallback={<PageSpinner />}>
      <CatalogBody searchParams={searchParams} />
    </Suspense>
  );
}
