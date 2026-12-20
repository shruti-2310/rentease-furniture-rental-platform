"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "./page-header";
import { EmptyState, ErrorState } from "./states";

interface Report {
  title: string;
  columns: Array<{ key: string; label: string; money?: boolean }>;
  rows: Array<Record<string, string | number | null>>;
  totals?: Record<string, number>;
  range: { from: string; to: string };
}

const LABELS: Record<string, string> = {
  revenue: "Revenue by month",
  rentals: "Rentals",
  orders: "Orders",
  customers: "Customers",
  vendors: "Vendors",
  inventory: "Inventory & utilisation",
  maintenance: "Maintenance",
  returns: "Returns",
  "damage-claims": "Damage claims",
  cities: "City-wise performance",
  payments: "Payments",
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Report picker with date range, on-screen table and CSV download (admin and vendor). */
export function ReportsView({ base, types }: { base: string; types: string[] }) {
  const [type, setType] = useState(types[0]);
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 180 * 86_400_000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [downloading, setDownloading] = useState(false);
  const q = useQuery({ queryKey: ["report", base, type, from, to], queryFn: () => api.get<Report>(`${base}/${type}`, { from, to }).then((r) => r.data) });

  async function download() {
    setDownloading(true);
    try {
      const res = await fetch(`/api/v1${base}/${type}?${new URLSearchParams({ from, to, format: "csv" })}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.headers.get("content-disposition")?.match(/filename="(.+)"/)?.[1] ?? `${type}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloading(false);
    }
  }

  const r = q.data;
  const cell = (c: Report["columns"][number], v: string | number | null) => (c.money ? formatPaise(Number(v) || 0, true) : v === null || v === "" ? "—" : String(v));

  return (
    <>
      <PageHeader title="Reports" description="Built from live records. Money columns export in rupees." />
      <div className="mb-4 flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="grid gap-1.5 sm:w-60">
          <Label>Report</Label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{types.map((t) => <SelectItem key={t} value={t}>{LABELS[t] ?? t}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="rep-from">From</Label><Input id="rep-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="grid gap-1.5"><Label htmlFor="rep-to">To</Label><Input id="rep-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>
        <Button className="sm:ml-auto" variant="outline" onClick={download} disabled={downloading || !r}>{downloading ? <Loader2 className="animate-spin" /> : <Download />} Download CSV</Button>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !r ? <p className="p-6 text-sm text-muted-foreground">Loading…</p> : r.rows.length === 0 ? <EmptyState title="No records in this period" /> : (
          <>
            <p className="border-b px-3 py-2 text-sm text-muted-foreground">{r.title} · {r.rows.length} row(s) · {r.range.from} to {r.range.to}{type === "inventory" ? " (current stock; not date-filtered)" : ""}</p>
            <div className="max-h-[60svh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card"><tr className="border-b text-left text-xs text-muted-foreground">{r.columns.map((c) => <th key={c.key} className={c.money ? "px-3 py-2 text-right font-medium whitespace-nowrap" : "px-3 py-2 font-medium whitespace-nowrap"}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {r.rows.slice(0, 500).map((row, i) => <tr key={i} className="border-b last:border-0">{r.columns.map((c) => <td key={c.key} className={c.money ? "px-3 py-2 text-right tabular-nums whitespace-nowrap" : "px-3 py-2 whitespace-nowrap"}>{cell(c, row[c.key])}</td>)}</tr>)}
                </tbody>
                {r.totals && Object.keys(r.totals).length > 0 && (
                  <tfoot className="sticky bottom-0 bg-muted"><tr className="font-medium">{r.columns.map((c, i) => <td key={c.key} className={c.money ? "px-3 py-2 text-right tabular-nums whitespace-nowrap" : "px-3 py-2"}>{c.money ? formatPaise(r.totals![c.key] ?? 0, true) : i === 0 ? "Total" : ""}</td>)}</tr></tfoot>
                )}
              </table>
            </div>
            {r.rows.length > 500 && <p className="border-t px-3 py-2 text-xs text-muted-foreground">Showing the first 500 rows; the CSV contains all {r.rows.length}.</p>}
          </>
        )}
      </div>
    </>
  );
}
