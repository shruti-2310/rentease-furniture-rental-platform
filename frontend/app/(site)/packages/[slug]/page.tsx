import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSpinner } from "@/components/site/page-spinner";
import { PackageDetailView, type PackageDetail } from "@/components/site/packages-view";
import { packageKey } from "@/lib/catalog-query";
import { serverCityId, serverGet } from "@/lib/server-api";

export const metadata: Metadata = { title: "Package details" };

async function PackagePageBody({ params }: { params: PageProps<"/packages/[slug]">["params"] }) {
  const { slug } = await params;
  const cityId = await serverCityId();
  const res = cityId ? await serverGet<PackageDetail>(`/packages/${encodeURIComponent(slug)}`, { city: cityId }) : null;
  return <PackageDetailView key={slug} slug={slug} initial={res ? { key: packageKey(slug, cityId), data: res.data } : null} />;
}

export default function PackagePage({ params }: PageProps<"/packages/[slug]">) {
  return (
    <Suspense fallback={<PageSpinner />}>
      <PackagePageBody params={params} />
    </Suspense>
  );
}
