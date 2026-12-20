"use client";

import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Chart conventions (dataviz method):
 * - colours come from --chart-1/--chart-2 (validated CVD-safe pair, light + dark steps)
 * - one y-axis only; 2px lines; thin bars with 4px rounded data ends; recessive grid
 * - hover tooltip on every chart; legend whenever there are 2+ series
 * - every chart has a table view so values never depend on colour alone
 */
export interface Series {
  key: string;
  label: string;
  /** CSS colour, defaults to the series slot. */
  color?: string;
}

const SLOT = ["var(--chart-1)", "var(--chart-2)"];
const AXIS = { stroke: "var(--muted-foreground)", fontSize: 12, tickLine: false, axisLine: false } as const;

type Fmt = (v: number) => string;

function ChartTooltip({ active, payload, label, format, labelFormat }: TooltipContentProps<number, string> & { format: Fmt; labelFormat?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-popover-foreground">{labelFormat ? labelFormat(String(label)) : String(label)}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2 text-popover-foreground">
          <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="ml-auto font-medium tabular-nums">{format(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {series.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full" style={{ background: s.color ?? SLOT[i] }} aria-hidden />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

interface ChartCardProps<T extends Record<string, unknown>> {
  title: string;
  description?: string;
  data: T[];
  xKey: keyof T & string;
  series: Series[];
  kind: "line" | "bar" | "hbar";
  format?: Fmt;
  xFormat?: (v: string) => string;
  height?: number;
  empty?: string;
  action?: ReactNode;
}

export function ChartCard<T extends Record<string, unknown>>({ title, description, data, xKey, series, kind, format = (v) => String(v), xFormat, height = 240, empty = "No data for this period yet", action }: ChartCardProps<T>) {
  const [asTable, setAsTable] = useState(false);
  // Recharts is typed against plain records; xKey is validated by ChartCard's own generic.
  const rows = data as Array<Record<string, unknown>>;
  const xk: string = xKey;
  const hasData = data.some((d) => series.some((s) => Number(d[s.key]) > 0));
  const h = kind === "hbar" ? Math.max(160, data.length * 36 + 24) : height;

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4" aria-label={title}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-heading text-base font-semibold">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex items-center gap-1">
          {action}
          <Button variant="ghost" size="icon-sm" onClick={() => setAsTable((v) => !v)} aria-label={asTable ? "Show chart" : "Show as table"} title={asTable ? "Show chart" : "Show as table"}>
            {asTable ? <BarChart3 /> : <Table2 />}
          </Button>
        </div>
      </header>
      <Legend series={series} />

      {!hasData ? (
        <p className="grid place-items-center text-sm text-muted-foreground" style={{ height: Math.min(h, 160) }}>
          {empty}
        </p>
      ) : asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-3 font-medium">{xKey === "month" ? "Month" : "Item"}</th>
                {series.map((s) => (
                  <th key={s.key} className="py-1.5 pr-3 text-right font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-1.5 pr-3">{xFormat ? xFormat(String(d[xKey])) : String(d[xKey])}</td>
                  {series.map((s) => (
                    <td key={s.key} className="py-1.5 pr-3 text-right tabular-nums">
                      {format(Number(d[s.key]) || 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ height: h }} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            {kind === "line" ? (
              <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey={xk} {...AXIS} tickFormatter={xFormat} />
                <YAxis {...AXIS} width={56} tickFormatter={format} />
                <Tooltip content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} format={format} labelFormat={xFormat} />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} />
                {series.map((s, i) => (
                  <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? SLOT[i]} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} />
                ))}
              </LineChart>
            ) : kind === "bar" ? (
              <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%" barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey={xk} {...AXIS} tickFormatter={xFormat} />
                <YAxis {...AXIS} width={56} tickFormatter={format} allowDecimals={false} />
                <Tooltip content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} format={format} labelFormat={xFormat} />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
                {series.map((s, i) => (
                  <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? SLOT[i]} radius={[4, 4, 0, 0]} maxBarSize={36} />
                ))}
              </BarChart>
            ) : (
              <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barCategoryGap="28%">
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis type="number" {...AXIS} tickFormatter={format} allowDecimals={false} />
                <YAxis type="category" dataKey={xk} {...AXIS} width={130} interval={0} tick={{ fontSize: 12, fill: "var(--foreground)" }} tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)} />
                <Tooltip content={(p) => <ChartTooltip {...(p as TooltipContentProps<number, string>)} format={format} />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
                {series.map((s, i) => (
                  <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? SLOT[i]} radius={[0, 4, 4, 0]} maxBarSize={22} />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

/** Horizontal share bar for a few named parts (e.g. inventory states) with labels, not colour alone. */
export function BreakdownList({ items, format = (v) => String(v) }: { items: Array<{ label: string; value: number }>; format?: Fmt }) {
  const total = items.reduce((a, i) => a + i.value, 0) || 1;
  return (
    <ul className="grid gap-2.5">
      {items.map((i) => (
        <li key={i.label} className="grid gap-1">
          <div className="flex justify-between text-sm">
            <span>{i.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {format(i.value)} <span className="text-xs">({Math.round((i.value / total) * 100)}%)</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full bg-[var(--chart-1)]")} style={{ width: `${(i.value / total) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
