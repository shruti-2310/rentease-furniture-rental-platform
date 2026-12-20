import { CircleAlert, CircleCheck, CircleDot, Clock, CircleX } from "lucide-react";
import { cn } from "@/lib/utils";
import { humanize } from "@/lib/format";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const TONES: Record<Tone, string[]> = {
  success: ["approved", "active", "successful", "completed", "delivered", "resolved", "published", "paid", "available", "confirmed", "refunded", "processed", "settled", "closed", "in_stock"],
  warning: ["pending", "pending_approval", "pending_payment", "placed", "requested", "open", "extension_requested", "return_requested", "inspection_pending", "waiting_for_customer", "partially_confirmed", "partially_refunded", "partially_approved", "processing", "submitted", "under_review", "held", "on_hold", "unassigned", "investigating"],
  danger: ["rejected", "suspended", "failed", "cancelled", "damaged", "disputed", "hidden", "forfeited", "retired", "out_of_stock", "inactive"],
  info: ["scheduled", "assigned", "accepted", "in_progress", "on_the_way", "arrived", "pickup_scheduled", "reserved", "rented", "maintenance", "inspection", "picked_up", "draft", "archived"],
  neutral: [],
};

const STYLE: Record<Tone, string> = {
  success: "bg-success/10 text-success border-success/25",
  warning: "bg-warning/10 text-warning border-warning/25",
  danger: "bg-destructive/10 text-destructive border-destructive/25",
  info: "bg-accent text-accent-foreground border-primary/15",
  neutral: "bg-muted text-muted-foreground border-border",
};

const ICON: Record<Tone, typeof CircleCheck> = { success: CircleCheck, warning: Clock, danger: CircleX, info: CircleDot, neutral: CircleAlert };

export function toneFor(status: string | null | undefined): Tone {
  if (!status) return "neutral";
  return (Object.keys(TONES) as Tone[]).find((t) => TONES[t].includes(status)) ?? "neutral";
}

/** Status pill: icon + text label so state is never conveyed by colour alone. */
export function StatusBadge({ status, label, className }: { status: string | null | undefined; label?: string; className?: string }) {
  const tone = toneFor(status ?? "unassigned");
  const Icon = ICON[tone];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", STYLE[tone], className)}>
      <Icon className="size-3" aria-hidden />
      {label ?? humanize(status ?? "unassigned")}
    </span>
  );
}
