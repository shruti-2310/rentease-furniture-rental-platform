import { Loader2 } from "lucide-react";

/** Fallback for site pages that read the URL (filters, slugs) and so render after the shell. */
export function PageSpinner() {
  return (
    <div className="grid min-h-[50svh] place-items-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
    </div>
  );
}
