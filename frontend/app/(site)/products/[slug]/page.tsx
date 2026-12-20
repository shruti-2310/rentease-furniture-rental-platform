import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSpinner } from "@/components/site/page-spinner";
import { ProductDetailView } from "@/components/site/product-detail";
import { serverGet } from "@/lib/server-api";
import type { ProductDetail } from "@/lib/site";

export const metadata: Metadata = { title: "Product details" };

/** Renders the product into the HTML, so its photo and prices paint before the app hydrates. */
async function ProductPageBody({ params }: { params: PageProps<"/products/[slug]">["params"] }) {
  const { slug } = await params;
  const res = await serverGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`);
  return <ProductDetailView key={slug} slug={slug} initial={res?.data ?? null} />;
}

export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <Suspense fallback={<PageSpinner />}>
      <ProductPageBody params={params} />
    </Suspense>
  );
}
