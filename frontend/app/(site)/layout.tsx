import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";

function HeaderFallback() {
  return (
    <div className="sticky top-0 z-40 border-b bg-background">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center px-4 sm:px-6"><Logo /></div>
    </div>
  );
}

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Suspense fallback={<HeaderFallback />}>
        <SiteHeader />
      </Suspense>
      {/* No Suspense here: static pages paint straight from the HTML. Pages that read the URL add their own. */}
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
