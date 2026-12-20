import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  href?: string;
  /** Draws attention when something needs action (e.g. pending approvals > 0). */
  attention?: boolean;
}

/** Stat tile: one headline number, a label and optional context. */
export function KpiCard({ label, value, hint, icon: Icon, href, attention }: KpiCardProps) {
  const body = (
    <div
      className={cn(
        "group relative flex h-full flex-col gap-2 rounded-xl border bg-card p-4 transition-colors",
        href && "hover:border-primary/40 hover:bg-accent/40",
        attention && "border-warning/40",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{label}</span>
        {Icon && <Icon className={cn("size-4 text-muted-foreground", attention && "text-warning")} aria-hidden />}
      </div>
      <span className="font-heading text-2xl font-semibold tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {href && <ArrowUpRight className="absolute right-3 bottom-3 size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      {body}
    </Link>
  ) : (
    body
  );
}

export function KpiGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4", className)}>{children}</div>;
}

export function KpiSkeleton({ count = 8 }: { count?: number }) {
  return (
    <KpiGrid>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-[104px] rounded-xl" />
      ))}
    </KpiGrid>
  );
}
