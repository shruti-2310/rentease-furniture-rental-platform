import { Suspense } from "react";

// Auth-gated client dashboards: the shell renders only after the session check, so these
// routes intentionally block on navigation (opt out of instant-navigation validation).
export const instant = false;

import { Loader2 } from "lucide-react";
import { DeliveryShell } from "@/components/dashboard/role-shells";

export default function DeliveryLayout({ children }: LayoutProps<"/delivery">) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-svh place-items-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      }
    >
      <DeliveryShell>{children}</DeliveryShell>
    </Suspense>
  );
}
