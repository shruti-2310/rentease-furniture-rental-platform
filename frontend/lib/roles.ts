import type { Role } from "@/types/auth";

/** Where each role lands after signing in. */
export const ROLE_HOME: Record<Role, string> = {
  customer: "/customer",
  vendor: "/vendor",
  delivery: "/delivery",
  admin: "/admin",
};

export const ROLE_LABEL: Record<Role, string> = {
  customer: "Customer",
  vendor: "Vendor",
  delivery: "Delivery staff",
  admin: "Super admin",
};

/** Only allow same-site relative redirects (prevents open redirects via ?next=). */
export function safeNext(next: string | null | undefined, role: Role): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) {
    const panel = Object.values(ROLE_HOME).find((p) => next === p || next.startsWith(`${p}/`));
    if (!panel || panel === ROLE_HOME[role]) return next;
  }
  return ROLE_HOME[role];
}
