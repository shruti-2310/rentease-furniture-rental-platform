import { Suspense } from "react";

// Auth-gated client dashboards: the shell renders only after the session check, so these
// routes intentionally block on navigation (opt out of instant-navigation validation).
export const instant = false;

import { Loader2 } from "lucide-react";
import { CustomerShell } from "@/components/dashboard/role-shells";

export default function CustomerLayout({ children }: LayoutProps<"/customer">) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-svh place-items-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      }
    >
      <CustomerShell>{children}</CustomerShell>
    </Suspense>
  );
}
