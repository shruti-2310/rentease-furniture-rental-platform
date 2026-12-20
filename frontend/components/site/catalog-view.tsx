"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, SearchX, SlidersHorizontal, X } from "lucide-react";
import { api, type ApiMeta } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CONDITION_LABEL, GROUP_LABEL, tenureLabel, useCity, type Category } from "@/lib/site";
import { CATALOG_FILTER_KEYS, catalogKey, catalogQuery, type CatalogInitial, type CatalogResult } from "@/lib/catalog-query";
import { ProductCard, ProductCardSkeleton } from "./product-card";
import { ErrorState } from "@/components/dashboard/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type Result = CatalogResult;

const SORTS = [
  { value: "relevance", label: "Recommended" },
  { value: "popular", label: "Most rented" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "rating", label: "Top rated" },
  { value: "newest", label: "Newest" },
];
const TENURES = [3, 6, 9, 12, 18, 24];
const FILTER_KEYS = CATALOG_FILTER_KEYS;

function useParamsState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = (k: string) => params.get(k) ?? "";
  const list = (k: string) => (params.get(k) ?? "").split(",").filter(Boolean);
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const toggleIn = (k: string, v: string) => {
    const cur = list(k);
    update({ [k]: (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]).join(",") || null });
  };
  return { params, get, list, update, toggleIn };
}

function Filters({ cats, brands, s }: { cats: Category[]; brands: Result["facets"]["brands"]; s: ReturnType<typeof useParamsState> }) {
  const group = s.get("group");
  const category = s.get("category");
  const [min, setMin] = useState(s.get("minPrice") ? String(Number(s.get("minPrice")) / 100) : "");
  const [max, setMax] = useState(s.get("maxPrice") ? String(Number(s.get("maxPrice")) / 100) : "");
  const visible = cats.filter((c) => !group || c.group === group);
  const selectedBrands = s.list("brand");
  const conditions = s.list("condition");

  return (
    <div className="grid gap-6 text-sm">
      <fieldset className="grid gap-1">
        <legend className="mb-2 font-semibold">Category</legend>
        <button type="button" onClick={() => s.update({ category: null })} className={cn("rounded-md px-2 py-1 text-left hover:bg-accent", !category && "bg-accent font-medium")}>All {group ? GROUP_LABEL[group].toLowerCase() : "categories"}</button>
        {visible.map((c) => (
          <div key={c._id} className="grid gap-0.5">
            <button type="button" aria-pressed={category === c.slug} onClick={() => s.update({ category: c.slug })} className={cn("flex justify-between rounded-md px-2 py-1 text-left hover:bg-accent", category === c.slug && "bg-accent font-medium")}>
              {c.name}<span className="text-xs text-muted-foreground">{c.productCount}</span>
            </button>
            {(category === c.slug || c.children?.some((x) => x.slug === category)) &&
              c.children?.filter((x) => x.productCount > 0).map((x) => (
                <button key={x._id} type="button" aria-pressed={category === x.slug} onClick={() => s.update({ category: x.slug })} className={cn("ml-3 flex justify-between rounded-md px-2 py-1 text-left text-muted-foreground hover:bg-accent", category === x.slug && "bg-accent font-medium text-foreground")}>
                  {x.name}<span className="text-xs">{x.productCount}</span>
                </button>
              ))}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-semibold">Monthly rent (₹)</legend>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const toPaise = (v: string) => (v && Number(v) >= 0 ? String(Math.round(Number(v) * 100)) : null);
            s.update({ minPrice: toPaise(min), maxPrice: toPaise(max) });
          }}
        >
          <Input aria-label="Minimum rent" inputMode="numeric" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ""))} className="h-8" />
          <span aria-hidden>–</span>
          <Input aria-label="Maximum rent" inputMode="numeric" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value.replace(/[^\d]/g, ""))} className="h-8" />
          <Button type="submit" size="sm" variant="outline">Go</Button>
        </form>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">Plan length</legend>
        <Select value={s.get("tenure") || "any"} onValueChange={(v) => s.update({ tenure: v === "any" ? null : v })}>
          <SelectTrigger className="w-full" aria-label="Plan length"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any length</SelectItem>
            {TENURES.map((t) => <SelectItem key={t} value={String(t)}>{tenureLabel(t)}</SelectItem>)}
          </SelectContent>
        </Select>
      </fieldset>

      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="in-stock" className="font-semibold">In stock only</Label>
        <Switch id="in-stock" checked={s.get("availability") === "in_stock"} onCheckedChange={(c) => s.update({ availability: c ? "in_stock" : null })} />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">Condition</legend>
        {Object.entries(CONDITION_LABEL).map(([v, label]) => (
          <label key={v} className="flex items-center gap-2">
            <Checkbox checked={conditions.includes(v)} onCheckedChange={() => s.toggleIn("condition", v)} />{label}
          </label>
        ))}
      </fieldset>

      {brands.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">Brand</legend>
          {brands.map((b) => (
            <label key={b.name} className="flex items-center gap-2">
              <Checkbox checked={selectedBrands.some((x) => x.toLowerCase() === b.name.toLowerCase())} onCheckedChange={() => s.toggleIn("brand", b.name)} />
              <span className="flex-1">{b.name}</span><span className="text-xs text-muted-foreground">{b.count}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

/** `initial`: the first page as the server rendered it, shown until the client knows the city. */
export function CatalogView({ initial }: { initial?: CatalogInitial | null }) {
  const s = useParamsState();
  const { cityId, city, ready } = useCity();
  const page = Number(s.get("page")) || 1;
  const query = catalogQuery(s.get);
  const key = catalogKey(query, cityId, page);
  const fromServer = initial && initial.key === key ? initial.result : undefined;
  const q = useQuery({
    queryKey: ["products", "catalog", query, cityId, page],
    queryFn: () => api.get<Result>("/products", { ...query, city: cityId ?? undefined, page, limit: 24 }),
    placeholderData: keepPreviousData,
    initialData: fromServer,
    enabled: ready,
  });
  // Before the city is known (server render and hydration) show the server's page as-is.
  const data = ready ? q.data : (q.data ?? initial?.result);
  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api.get<Category[]>("/categories").then((r) => r.data), staleTime: 10 * 60_000 });
  const meta: ApiMeta | undefined = data?.meta;
  const items = data?.data.items;
  const brands = data?.data.facets.brands ?? [];
  const group = s.get("group");
  const catName = (() => {
    for (const c of cats.data ?? []) {
      if (c.slug === s.get("category")) return c.name;
      const child = c.children?.find((x) => x.slug === s.get("category"));
      if (child) return child.name;
    }
    return null;
  })();
  const title = s.get("q") ? `Results for “${s.get("q")}”` : catName ?? (group ? GROUP_LABEL[group] : "All products");
  const active = FILTER_KEYS.filter((k) => k !== "q" && k !== "group" && s.get(k));

  const filters = <Filters key={s.params.toString()} cats={cats.data ?? []} brands={brands} s={s} />;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Home</Link> <span aria-hidden>/</span> <Link href="/products" className="hover:text-foreground">Products</Link>
      </nav>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-semibold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            {meta ? `${formatNumber(meta.total)} product${meta.total === 1 ? "" : "s"}` : "Loading…"}{city && ` delivered in ${city.name}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="lg:hidden"><SlidersHorizontal /> Filters{active.length > 0 && ` (${active.length})`}</Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-80 max-w-[85vw] overflow-y-auto">
              <SheetHeader><SheetTitle>Filters</SheetTitle></SheetHeader>
              <div className="px-4">{filters}</div>
              <SheetFooter />
            </SheetContent>
          </Sheet>
          <Select value={s.get("sort") || "relevance"} onValueChange={(v) => s.update({ sort: v === "relevance" ? null : v })}>
            <SelectTrigger size="sm" aria-label="Sort by" className="min-w-44"><SelectValue /></SelectTrigger>
            <SelectContent>{SORTS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {(["", "furniture", "appliances", "essentials"] as const).map((g) => (
          <Button key={g || "all"} size="sm" variant={group === g ? "default" : "outline"} className="rounded-full" aria-pressed={group === g} onClick={() => s.update({ group: g || null, category: null })}>
            {g ? GROUP_LABEL[g] : "Everything"}
          </Button>
        ))}
        {active.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => s.update(Object.fromEntries(active.map((k) => [k, null])))}><X /> Clear filters</Button>
        )}
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden lg:block" aria-label="Filters">{filters}</aside>
        <section aria-label="Products" className={cn("min-w-0 transition-opacity", q.isFetching && q.isPlaceholderData && "opacity-60")}>
          {q.isError ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : !items ? (
            <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <li key={i}><ProductCardSkeleton /></li>)}</ul>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-16 text-center">
              <SearchX className="size-8 text-muted-foreground" aria-hidden />
              <p className="font-medium">Nothing matches these filters</p>
              <p className="max-w-sm text-sm text-muted-foreground">Try removing a filter or searching for something broader.</p>
              <Button asChild variant="outline" size="sm"><Link href="/products">See all products</Link></Button>
            </div>
          ) : (
            <>
              <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-3">
                {items.map((p, i) => <li key={p._id} className="grid"><ProductCard p={p} priority={i < 4} /></li>)}
              </ul>
              {meta && meta.totalPages > 1 && (
                <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => s.update({ page: page > 2 ? String(page - 1) : null })}><ChevronLeft /> Previous</Button>
                  <span className="px-2 text-sm text-muted-foreground">Page {page} of {meta.totalPages}</span>
                  <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => s.update({ page: String(page + 1) })}>Next <ChevronRight /></Button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
