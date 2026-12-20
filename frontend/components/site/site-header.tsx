"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Heart, LayoutDashboard, LogOut, Menu, Search, ShoppingCart, User } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useLogout, useMe } from "@/hooks/use-auth";
import { ROLE_HOME, ROLE_LABEL } from "@/lib/roles";
import { useCart } from "@/lib/site";
import { CitySelect } from "./city-select";

const LINKS = [
  { href: "/products?group=furniture", label: "Furniture" },
  { href: "/products?group=appliances", label: "Appliances" },
  { href: "/products?group=essentials", label: "Essentials" },
  { href: "/packages", label: "Packages" },
];

function SearchBox({ onDone, className }: { onDone?: () => void; className?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        router.push(term ? `/products?q=${encodeURIComponent(term)}` : "/products");
        onDone?.();
      }}
    >
      <label className="relative block">
        <span className="sr-only">Search products</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search beds, sofas, ACs…" className="h-9 rounded-full bg-card pl-9" type="search" />
      </label>
    </form>
  );
}

function AccountMenu() {
  const { data: me, isPending } = useMe();
  const logout = useLogout();
  if (isPending) return <span className="size-9" />;
  if (!me) {
    return (
      <div className="hidden items-center gap-1 sm:flex">
        <Button asChild variant="ghost" size="sm"><Link href="/login">Sign in</Link></Button>
        <Button asChild size="sm"><Link href="/register">Get started</Link></Button>
      </div>
    );
  }
  const home = ROLE_HOME[me.user.role];
  const initials = me.user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu">
          <Avatar className="size-8"><AvatarFallback className="bg-primary text-xs text-primary-foreground">{initials}</AvatarFallback></Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="truncate">{me.user.name}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{ROLE_LABEL[me.user.role]}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href={home}><LayoutDashboard /> {me.user.role === "customer" ? "My account" : "Dashboard"}</Link></DropdownMenuItem>
        {me.user.role === "customer" && (
          <>
            <DropdownMenuItem asChild><Link href="/customer/rentals"><User /> My rentals</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link href="/customer/wishlist"><Heart /> Wishlist</Link></DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout.mutate()} disabled={logout.isPending}><LogOut /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CartButton() {
  const cart = useCart();
  const n = cart.data?.itemCount ?? 0;
  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link href="/cart" aria-label={n ? `Cart, ${n} item${n > 1 ? "s" : ""}` : "Cart"}>
        <ShoppingCart />
        {n > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">{n}</span>}
      </Link>
    </Button>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const { data: me } = useMe();
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu /></Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-80 max-w-[85vw]">
            <SheetHeader><SheetTitle className="sr-only">Menu</SheetTitle><Logo /></SheetHeader>
            <div className="grid gap-4 px-4">
              <SearchBox onDone={() => setOpen(false)} />
              <CitySelect className="w-full justify-start border border-input" />
              <nav className="grid gap-1" aria-label="Main">
                {LINKS.map((l) => (
                  <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 font-medium hover:bg-accent">{l.label}</Link>
                ))}
                <Link href="/products" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 font-medium hover:bg-accent">All products</Link>
              </nav>
              {!me && (
                <div className="grid gap-2">
                  <Button asChild><Link href="/register" onClick={() => setOpen(false)}>Get started</Link></Button>
                  <Button asChild variant="outline"><Link href="/login" onClick={() => setOpen(false)}>Sign in</Link></Button>
                </div>
              )}
            </div>
          </SheetContent>
        </Sheet>
        <Logo className="shrink-0" />
        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground">{l.label}</Link>
          ))}
        </nav>
        <SearchBox className="mx-auto hidden w-full max-w-sm md:block" />
        <div className="ml-auto flex items-center gap-0.5 md:ml-0">
          <CitySelect className="hidden sm:flex" />
          <ThemeToggle />
          {me?.user.role === "customer" && (
            <Button asChild variant="ghost" size="icon" className="hidden sm:inline-flex"><Link href="/customer/wishlist" aria-label="Wishlist"><Heart /></Link></Button>
          )}
          <CartButton />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
