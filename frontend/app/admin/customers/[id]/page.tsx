"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatPaise, humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { Field, Section } from "@/components/dashboard/detail-sheet";
import { Skeleton } from "@/components/ui/skeleton";

interface CustomerDetail {
  user: { id: string; name: string; email: string; phone: string | null; status: string; createdAt: string; lastLoginAt: string | null; referralCode: string | null };
  addresses: Array<{ _id: string; label: string; line1: string; postalCode: string; city?: { name: string }; isDefault: boolean }>;
  rentals: Array<{ _id: string; rentalNumber: string; status: string; startDate: string; endDate: string; monthlyRentPaise: number; product?: { name: string } }>;
  orders: Array<{ _id: string; orderNumber: string; status: string; paymentStatus: string; pricing: { payableNowPaise: number }; createdAt: string }>;
  payments: Array<{ _id: string; paymentNumber: string; purpose: string; status: string; amountPaise: number; createdAt: string; isSimulated: boolean }>;
  tickets: Array<{ _id: string; ticketNumber: string; status: string; category: string; createdAt: string }>;
}

function MiniTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">None.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b last:border-0">{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["admin-customer", id], queryFn: () => api.get<CustomerDetail>(`/admin/customers/${id}`).then((r) => r.data) });
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96 rounded-xl" />;
  const { user, addresses, rentals, orders, payments, tickets } = q.data;
  const keys = [["admin-customer", id], ["admin-customers"]];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={user.name}
        description={<span className="flex items-center gap-2">{user.email} <StatusBadge status={user.status} /></span>}
        actions={
          user.status === "suspended" ? (
            <ActionButton label="Reactivate" path={`/admin/users/${user.id}/activate`} confirm={{ title: `Reactivate ${user.name}?`, description: "They will be able to sign in again." }} successMessage="Customer reactivated" invalidate={keys} />
          ) : (
            <ActionButton label="Suspend" variant="destructive" path={`/admin/users/${user.id}/suspend`} reason="required" confirm={{ title: `Suspend ${user.name}?`, description: "They are signed out immediately and cannot sign in until reactivated. Existing rentals are not cancelled." , confirmLabel: "Suspend" }} successMessage="Customer suspended" invalidate={keys} />
          )
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border bg-card p-4">
          <dl className="grid gap-2">
            <Field label="Mobile">{user.phone ?? "—"}</Field>
            <Field label="Joined">{formatDate(user.createdAt)}</Field>
            <Field label="Last sign-in">{formatDateTime(user.lastLoginAt)}</Field>
            <Field label="Referral code">{user.referralCode ?? "—"}</Field>
          </dl>
        </section>
        <section className="rounded-xl border bg-card p-4 lg:col-span-2">
          <Section title="Addresses">
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {addresses.map((a) => <li key={a._id} className="rounded-lg border p-3"><p className="font-medium">{a.label}{a.isDefault && " · default"}</p><p className="text-muted-foreground">{a.line1}, {a.city?.name} {a.postalCode}</p></li>)}
              {addresses.length === 0 && <li className="text-muted-foreground">No saved addresses.</li>}
            </ul>
          </Section>
        </section>
      </div>
      <Section title={`Rentals (${rentals.length})`}>
        <MiniTable head={["Rental", "Product", "Period", "Monthly", "Status"]} rows={rentals.map((r) => [<Link key="l" className="font-medium hover:underline" href={`/admin/rentals/${r._id}`}>{r.rentalNumber}</Link>, r.product?.name, `${formatDate(r.startDate)} → ${formatDate(r.endDate)}`, formatPaise(r.monthlyRentPaise), <StatusBadge key="s" status={r.status} />])} />
      </Section>
      <Section title={`Orders (${orders.length})`}>
        <MiniTable head={["Order", "Placed", "Paid at checkout", "Payment", "Status"]} rows={orders.map((o) => [<Link key="l" className="font-medium hover:underline" href={`/admin/orders/${o._id}`}>{o.orderNumber}</Link>, formatDate(o.createdAt), formatPaise(o.pricing.payableNowPaise), <StatusBadge key="p" status={o.paymentStatus} />, <StatusBadge key="s" status={o.status} />])} />
      </Section>
      <Section title={`Payments (${payments.length})`}>
        <MiniTable head={["Payment", "Date", "Purpose", "Amount", "Status"]} rows={payments.map((p) => [p.paymentNumber, formatDate(p.createdAt), humanize(p.purpose), `${formatPaise(p.amountPaise)}${p.isSimulated ? " (simulated)" : ""}`, <StatusBadge key="s" status={p.status} />])} />
      </Section>
      <Section title={`Support tickets (${tickets.length})`}>
        <MiniTable head={["Ticket", "Opened", "Category", "Status"]} rows={tickets.map((t) => [t.ticketNumber, formatDate(t.createdAt), humanize(t.category), <StatusBadge key="s" status={t.status} />])} />
      </Section>
    </div>
  );
}
