"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, Loader2, LogOut, Menu, PanelLeftClose, PanelLeftOpen, User } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLogout, useMe } from "@/hooks/use-auth";
import { ROLE_HOME, ROLE_LABEL } from "@/lib/roles";
import { cn } from "@/lib/utils";
import type { Me, Role } from "@/types/auth";
import { NotificationBell } from "./notification-bell";
import { VerifyEmailBanner } from "./verify-email-banner";
import type { NavSection } from "./nav";

const COLLAPSE_KEY = "rentease-sidebar-collapsed";

function isActive(pathname: string, href: string, home: string) {
  return href === home ? pathname === home : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ nav, home, collapsed, onNavigate }: { nav: NavSection[]; home: string; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-4" aria-label="Main">
      {nav.map((section, i) => (
        <div key={section.title ?? i} className="grid gap-0.5">
          {section.title && !collapsed && <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{section.title}</p>}
          {section.items.map((item) => {
            const active = isActive(pathname, item.href, home);
            const link = (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground/80",
                  collapsed && "justify-center px-0",
                )}
              >
                <item.icon className="size-4 shrink-0" aria-hidden />
                {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
              </Link>
            );
            return collapsed ? (
              <Tooltip key={item.href}>
                <TooltipTrigger asChild>{link}</TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            ) : (
              link
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Breadcrumbs({ nav, home }: { nav: NavSection[]; home: string }) {
  const pathname = usePathname();
  const items = nav.flatMap((s) => s.items);
  const current = items.filter((i) => isActive(pathname, i.href, home)).sort((a, b) => b.href.length - a.href.length)[0];
  const deeper = current && pathname !== current.href;
  return (
    <ol className="hidden items-center gap-1 text-sm text-muted-foreground md:flex" aria-label="Breadcrumb">
      <li>
        <Link href={home} className="hover:text-foreground">
          Dashboard
        </Link>
      </li>
      {current && current.href !== home && (
        <>
          <ChevronRight className="size-3.5" aria-hidden />
          <li>{deeper ? <Link href={current.href} className="hover:text-foreground">{current.label}</Link> : <span className="text-foreground">{current.label}</span>}</li>
        </>
      )}
      {deeper && (
        <>
          <ChevronRight className="size-3.5" aria-hidden />
          <li className="text-foreground">Details</li>
        </>
      )}
    </ol>
  );
}

/**
 * Authenticated dashboard frame for one role. The proxy only checks a cookie hint;
 * this confirms the session with the API and redirects if it isn't valid.
 */
export function DashboardShell({ role, nav, children, header }: { role: Role; nav: NavSection[]; children: ReactNode; header?: (me: Me) => ReactNode }) {
  const { data: me, isLoading, isError, refetch } = useMe();
  const logout = useLogout();
  const router = useRouter();
  const pathname = usePathname();
  // The shell only renders on the client (after the session check), so reading storage here is safe.
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const home = ROLE_HOME[role];

  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });

  useEffect(() => {
    if (isLoading || isError) return;
    if (!me) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (me.user.role !== role) router.replace(ROLE_HOME[me.user.role]);
  }, [me, isLoading, isError, role, router, pathname]);

  if (isError) {
    return (
      <div className="grid min-h-svh place-items-center p-6 text-center">
        <div className="grid gap-3">
          <p className="text-muted-foreground">We couldn&apos;t reach RentEase right now.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (isLoading || !me || me.user.role !== role) {
    return (
      <div className="grid min-h-svh place-items-center" aria-busy="true">
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }

  const initials = me.user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="flex min-h-svh">
      {/* Desktop sidebar */}
      <aside className={cn("sticky top-0 hidden h-svh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 lg:flex", collapsed ? "w-[68px]" : "w-64")}>
        <div className={cn("flex h-16 items-center border-b px-4", collapsed && "justify-center px-0")}>
          {collapsed ? (
            <Link href={home} aria-label="RentEase home" className="grid size-8 place-items-center rounded-lg bg-primary font-heading text-primary-foreground">
              R
            </Link>
          ) : (
            <Logo href={home} />
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <NavLinks nav={nav} home={home} collapsed={collapsed} />
        </div>
        <div className="border-t p-3">
          <Button variant="ghost" size="sm" className={cn("w-full justify-start", collapsed && "justify-center")} onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!collapsed && "Collapse"}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-6">
          {/* Mobile menu */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetHeader className="border-b">
                <SheetTitle>
                  <Logo href={home} />
                </SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto p-3">
                <NavLinks nav={nav} home={home} onNavigate={() => setMobileOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
          <span className="lg:hidden">
            <Logo href={home} className="[&_span]:text-lg" />
          </span>
          <Breadcrumbs nav={nav} home={home} />
          <div className="ml-auto flex items-center gap-1">
            {header?.(me)}
            <ThemeToggle />
            <NotificationBell allHref={`${home}/notifications`} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-9 gap-2 px-1.5" aria-label="Account menu">
                  <Avatar className="size-7">
                    <AvatarFallback className="bg-primary text-xs text-primary-foreground">{initials}</AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-32 truncate text-sm md:inline">{me.user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <p className="truncate">{me.user.name}</p>
                  <p className="truncate text-xs font-normal text-muted-foreground">{me.user.email}</p>
                  <p className="mt-1 text-xs font-normal text-muted-foreground">{me.vendor?.businessName ?? ROLE_LABEL[role]}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href={role === "vendor" ? "/vendor/profile" : `${home}/profile`}>
                    <User /> Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => logout.mutate()} disabled={logout.isPending}>
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        {!me.user.emailVerified && <VerifyEmailBanner email={me.user.email} />}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
