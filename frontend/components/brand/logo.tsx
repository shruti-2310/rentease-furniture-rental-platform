import Link from "next/link";
import { cn } from "@/lib/utils";

/** RentEase wordmark with a simple sofa-arch mark. */
export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 text-primary", className)} aria-label="RentEase home">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="9" className="fill-primary" />
        <path
          d="M8 21v-5a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v5M6.5 21h19M10 21v2.5M22 21v2.5M11 13v-1.5A2.5 2.5 0 0 1 13.5 9h5a2.5 2.5 0 0 1 2.5 2.5V13"
          fill="none"
          className="stroke-primary-foreground"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-heading text-xl font-semibold tracking-tight">RentEase</span>
    </Link>
  );
}
