import Link from "next/link";
import { Logo } from "@/components/brand/logo";

const COLS = [
  { title: "Rent", links: [{ href: "/products?group=furniture", label: "Furniture" }, { href: "/products?group=appliances", label: "Appliances" }, { href: "/products?group=essentials", label: "Home essentials" }, { href: "/packages", label: "Room & move-in packages" }] },
  { title: "Account", links: [{ href: "/customer", label: "My account" }, { href: "/customer/rentals", label: "My rentals" }, { href: "/cart", label: "Cart" }, { href: "/customer/support", label: "Help & support" }] },
  { title: "Partners", links: [{ href: "/become-a-vendor", label: "Become a vendor" }, { href: "/login", label: "Vendor sign in" }] },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-secondary/50">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="grid content-start gap-3">
          <Logo />
          <p className="max-w-xs text-sm text-muted-foreground">Rent premium furniture and appliances on flexible monthly plans. Serving Ahmedabad and Gandhinagar.</p>
        </div>
        {COLS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="grid content-start gap-2 text-sm">
            <p className="font-semibold">{c.title}</p>
            {c.links.map((l) => (
              <Link key={l.href} href={l.href} prefetch={false} className="text-muted-foreground hover:text-foreground">{l.label}</Link>
            ))}
          </nav>
        ))}
      </div>
      <div className="border-t">
        <p className="mx-auto w-full max-w-7xl px-4 py-4 text-xs text-muted-foreground sm:px-6">© RentEase. Payments in this build are simulated; no real money moves.</p>
      </div>
    </footer>
  );
}
