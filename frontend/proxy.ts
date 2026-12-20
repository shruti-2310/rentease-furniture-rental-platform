import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic page guards. The `re_role` cookie is only a hint set by the API;
 * the API itself authorises every request, so a forged hint grants no data.
 */
const PANELS: Record<string, string> = {
  "/customer": "customer",
  "/vendor": "vendor",
  "/delivery": "delivery",
  "/admin": "admin",
};
const ROLE_HOME: Record<string, string> = { customer: "/customer", vendor: "/vendor", delivery: "/delivery", admin: "/admin" };
const AUTH_PAGES = ["/login", "/register", "/become-a-vendor"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const role = request.cookies.get("re_role")?.value;

  const panel = Object.keys(PANELS).find((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (panel) {
    if (!role) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(url);
    }
    if (PANELS[panel] !== role) {
      return NextResponse.redirect(new URL(ROLE_HOME[role] ?? "/", request.url));
    }
  }

  if (role && ROLE_HOME[role] && AUTH_PAGES.includes(pathname)) {
    return NextResponse.redirect(new URL(ROLE_HOME[role], request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/customer/:path*", "/vendor/:path*", "/delivery/:path*", "/admin/:path*", "/login", "/register", "/become-a-vendor"],
};
