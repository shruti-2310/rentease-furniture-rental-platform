"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { ResourceList } from "@/components/dashboard/resource-list";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { Button } from "@/components/ui/button";
import { formatPaise } from "@/lib/format";

interface Row { _id: string; name: string; status: string; minMonthlyPaise: number; depositPaise: number; planCount: number; unitCount: number; availableUnits: number; rejectionReason?: string; images?: Array<{ url: string }>; category?: { name: string } }

export default function VendorProductsPage() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Products" description="Drafts are private. Submit a product with photos and at least one plan for review; only approved products appear in the marketplace." actions={<Button asChild size="sm"><Link href="/vendor/products/new"><Plus /> Add product</Link></Button>} />
      <ResourceList<Row>
        queryKey="vendor-products"
        endpoint="/vendor/products"
        search={{ placeholder: "Search your products" }}
        filters={[{ param: "status", label: "Status", options: ["draft", "pending_approval", "approved", "rejected", "suspended", "archived"].map((value) => ({ value })) }]}
        onRowClick={(r) => router.push(`/vendor/products/${r._id}`)}
        columns={[
          {
            key: "n",
            header: "Product",
            cell: (r) => (
              <span className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.images?.[0] ? <img loading="lazy" decoding="async" src={r.images[0].url} alt="" className="size-10 shrink-0 rounded-md border object-cover" /> : <span className="size-10 shrink-0 rounded-md border bg-muted" />}
                <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block text-xs text-muted-foreground">{r.category?.name}</span></span>
              </span>
            ),
          },
          { key: "p", header: "From", cell: (r) => (r.planCount ? `${formatPaise(r.minMonthlyPaise)}/mo` : <span className="text-warning">No plans</span>), hideBelow: "sm" },
          { key: "u", header: "Stock", cell: (r) => (r.unitCount ? `${r.availableUnits} free / ${r.unitCount}` : <span className="text-muted-foreground">No units</span>), hideBelow: "md" },
          { key: "s", header: "Status", cell: (r) => <span><StatusBadge status={r.status} />{r.rejectionReason && ["rejected", "suspended"].includes(r.status) && <span className="block max-w-56 text-xs text-muted-foreground">{r.rejectionReason}</span>}</span> },
        ]}
        empty={{ title: "No products yet", description: "Add your first product to start renting." }}
      />
    </>
  );
}
