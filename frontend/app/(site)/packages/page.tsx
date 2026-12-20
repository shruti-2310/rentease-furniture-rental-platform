import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSpinner } from "@/components/site/page-spinner";
import { PackagesList } from "@/components/site/packages-view";
import { packagesKey } from "@/lib/catalog-query";
import { serverCityId, serverGet } from "@/lib/server-api";
import type { PackageCard } from "@/lib/site";

export const metadata: Metadata = { title: "Room and move-in packages", description: "Furnish a whole room in one order with bundle discounts." };

/** Renders the package list into the HTML, so photos paint before the app hydrates. */
async function PackagesBody({ searchParams }: { searchParams: PageProps<"/packages">["searchParams"] }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const kind = one(sp.kind);
  const audience = one(sp.audience);
  const cityId = await serverCityId();
  const res = cityId ? await serverGet<PackageCard[]>("/packages", { kind, audience, city: cityId }) : null;
  return <PackagesList initial={res ? { key: packagesKey(kind, audience, cityId), data: res.data } : null} />;
}

export default function PackagesPage({ searchParams }: PageProps<"/packages">) {
  return (
    <Suspense fallback={<PageSpinner />}>
      <PackagesBody searchParams={searchParams} />
    </Suspense>
  );
}
