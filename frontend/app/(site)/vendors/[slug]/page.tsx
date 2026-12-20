import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSpinner } from "@/components/site/page-spinner";
import { VendorPublicView, type PublicVendor, type VendorProducts } from "@/components/site/vendor-view";
import { vendorProductsKey } from "@/lib/catalog-query";
import { serverCityId, serverGet } from "@/lib/server-api";

export const metadata: Metadata = { title: "Rental partner" };

/** Renders the partner and their products into the HTML, so the page paints before the app hydrates. */
async function VendorPageBody({ params }: { params: PageProps<"/vendors/[slug]">["params"] }) {
  const { slug } = await params;
  const [vendor, cityId] = await Promise.all([serverGet<PublicVendor>(`/vendors/${encodeURIComponent(slug)}`), serverCityId()]);
  const products = vendor && cityId ? await serverGet<VendorProducts>("/products", { vendor: slug, city: cityId, sort: "popular", limit: 48 }) : null;
  return (
    <VendorPublicView
      key={slug}
      slug={slug}
      vendor={vendor?.data ?? null}
      initialProducts={products ? { key: vendorProductsKey(slug, cityId), data: products.data } : null}
    />
  );
}

export default function VendorPage({ params }: PageProps<"/vendors/[slug]">) {
  return (
    <Suspense fallback={<PageSpinner />}>
      <VendorPageBody params={params} />
    </Suspense>
  );
}
