"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type ApiMeta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatNumber, humanize } from "@/lib/format";
import { EmptyState, ErrorState } from "./states";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  /** Hidden below this breakpoint to keep tables readable on phones. */
  hideBelow?: "sm" | "md" | "lg";
}

export interface SelectFilter {
  param: string;
  label: string;
  options: Array<{ value: string; label?: string }>;
}

interface ResourceListProps<T> {
  queryKey: string;
  endpoint: string;
  columns: Column<T>[];
  rowKey?: (row: T) => string;
  search?: { param?: string; placeholder: string };
  filters?: SelectFilter[];
  /** Fixed query params (e.g. a pre-filtered view). */
  baseQuery?: Record<string, string>;
  /** When the API wraps the list (e.g. { items, totals }). */
  select?: (data: unknown) => T[];
  onRowClick?: (row: T) => void;
  empty?: { title: string; description?: string };
  toolbar?: ReactNode;
  footer?: (data: unknown) => ReactNode;
  limit?: number;
  /** Use when two lists share a page, so their page numbers don't collide in the URL. */
  pageParam?: string;
}

const HIDE: Record<string, string> = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" };
const ALL = "__all__";

/** Reads/writes list state (page, search, filters) in the URL so views are shareable and survive reloads. */
export function useUrlParam(name: string): [string, (v: string | null) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const value = params.get(name) ?? "";
  const set = (v: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(name, v);
    else next.delete(name);
    if (name !== "page") next.delete("page");
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  return [value, set];
}

export function ResourceList<T extends { _id?: string }>({
  queryKey, endpoint, columns, rowKey, search, filters = [], baseQuery = {}, select, onRowClick, empty, toolbar, footer, limit = 20, pageParam = "page",
}: ResourceListProps<T>) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const searchParam = search?.param ?? "search";
  const page = Math.max(1, Number(params.get(pageParam)) || 1);
  const [draft, setDraft] = useState(params.get(searchParam) ?? "");

  const query: Record<string, string | number> = { ...baseQuery, page, limit };
  for (const f of filters) if (params.get(f.param)) query[f.param] = params.get(f.param)!;
  if (search && params.get(searchParam)) query[searchParam] = params.get(searchParam)!;

  const setParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!(pageParam in updates)) next.delete(pageParam);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  // Debounced search → URL.
  useEffect(() => {
    if (!search) return;
    const current = params.get(searchParam) ?? "";
    if (draft === current) return;
    const t = setTimeout(() => setParams({ [searchParam]: draft.trim() || null }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const q = useQuery({ queryKey: [queryKey, query], queryFn: () => api.get<unknown>(endpoint, query), placeholderData: (prev) => prev });
  const rows: T[] = q.data ? (select ? select(q.data.data) : (q.data.data as T[])) : [];
  const meta: ApiMeta | undefined = q.data?.meta;

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {(search || filters.length > 0 || toolbar) && (
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
          {search && (
            <div className="relative sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={search.placeholder} className="h-9 pl-8" aria-label={search.placeholder} />
            </div>
          )}
          {filters.map((f) => (
            <Select key={f.param} value={params.get(f.param) ?? ALL} onValueChange={(v) => setParams({ [f.param]: v === ALL ? null : v })}>
              <SelectTrigger className="h-9 sm:w-48" aria-label={f.label}>
                <SelectValue placeholder={f.label} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All {f.label.toLowerCase()}</SelectItem>
                {f.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label ?? humanize(o.value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          {toolbar && <div className="flex flex-wrap items-center gap-2 sm:ml-auto">{toolbar}</div>}
        </div>
      )}

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                {columns.map((c) => (
                  <th key={c.key} scope="col" className={cn("px-3 py-2.5 font-medium whitespace-nowrap", c.hideBelow && HIDE[c.hideBelow], c.className)}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={cn(q.isFetching && !q.isLoading && "opacity-60 transition-opacity")}>
              {q.isLoading &&
                Array.from({ length: 6 }, (_, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {columns.map((c) => (
                      <td key={c.key} className={cn("px-3 py-3", c.hideBelow && HIDE[c.hideBelow])}>
                        <Skeleton className="h-4 w-full max-w-40" />
                      </td>
                    ))}
                  </tr>
                ))}
              {!q.isLoading &&
                rows.map((row, i) => (
                  <tr
                    key={rowKey ? rowKey(row) : (row._id ?? i)}
                    className={cn("border-b last:border-0", onRowClick && "cursor-pointer hover:bg-accent/40")}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={onRowClick ? (e) => e.key === "Enter" && onRowClick(row) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn("px-3 py-2.5 align-middle", c.hideBelow && HIDE[c.hideBelow], c.className)}>
                        {c.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
          {!q.isLoading && rows.length === 0 && <EmptyState title={empty?.title ?? "Nothing here yet"} description={empty?.description} />}
        </div>
      )}

      {q.data && footer?.(q.data.data)}
      {meta && meta.total > 0 && (
        <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>
            {formatNumber((meta.page - 1) * meta.limit + 1)}–{formatNumber(Math.min(meta.page * meta.limit, meta.total))} of {formatNumber(meta.total)}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" disabled={meta.page <= 1} onClick={() => setParams({ [pageParam]: String(meta.page - 1) })} aria-label="Previous page">
              <ChevronLeft />
            </Button>
            <span className="px-1">
              {meta.page} / {meta.totalPages}
            </span>
            <Button variant="ghost" size="icon-sm" disabled={meta.page >= meta.totalPages} onClick={() => setParams({ [pageParam]: String(meta.page + 1) })} aria-label="Next page">
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
