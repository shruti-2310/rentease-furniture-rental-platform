"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { ProductForm } from "@/components/dashboard/product-form";

export default function NewProductPage() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <>
      <PageHeader title="Add product" description="Saved as a draft. Next you'll add rental plans and stock, then submit for review." />
      <ProductForm
        submitLabel="Save draft"
        onSubmit={async (body) => {
          const r = await api.post<{ _id: string }>("/vendor/products", { ...body, subcategory: body.subcategory ?? undefined });
          toast.success("Draft saved. Add rental plans next.");
          await qc.invalidateQueries({ queryKey: ["vendor-products"] });
          router.replace(`/vendor/products/${r.data._id}`);
        }}
      />
    </>
  );
}
