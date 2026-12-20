"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Mail, Phone, Wrench, ShoppingBag, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";

interface Faq { _id: string; key: string; title: string; body: string }

export default function SupportPage() {
  const contact = useQuery({ queryKey: ["support-contact"], queryFn: () => api.get<{ supportEmail: string; supportPhone: string | null }>("/content/support").then((r) => r.data) });
  const faqs = useQuery({ queryKey: ["faqs"], queryFn: () => api.get<Faq[]>("/content/cms/faq").then((r) => r.data) });
  return (
    <div className="grid max-w-4xl gap-6">
      <PageHeader title="Help & support" description="Most things can be done right from your dashboard." />
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: Wrench, title: "Something broken?", body: "Raise a maintenance request.", href: "/customer/maintenance", cta: "Report a problem" },
          { icon: ShoppingBag, title: "Order or delivery", body: "Track, reschedule or cancel.", href: "/customer/orders", cta: "My orders" },
          { icon: RotateCcw, title: "Return or extend", body: "Open the rental to extend or schedule a pickup.", href: "/customer/rentals", cta: "My rentals" },
        ].map((c) => (
          <div key={c.title} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
            <c.icon className="size-5 text-primary" aria-hidden />
            <p className="font-medium">{c.title}</p>
            <p className="flex-1 text-sm text-muted-foreground">{c.body}</p>
            <Button asChild size="sm" variant="outline" className="w-fit"><Link href={c.href}>{c.cta}</Link></Button>
          </div>
        ))}
      </div>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-heading text-lg font-semibold">Contact us</h2>
        {contact.data && (
          <ul className="grid gap-2 text-sm">
            <li className="flex items-center gap-2"><Mail className="size-4 text-muted-foreground" aria-hidden /><a href={`mailto:${contact.data.supportEmail}`} className="text-primary hover:underline">{contact.data.supportEmail}</a></li>
            {contact.data.supportPhone && <li className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" aria-hidden /><a href={`tel:${contact.data.supportPhone}`} className="text-primary hover:underline">{contact.data.supportPhone}</a></li>}
          </ul>
        )}
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-heading text-lg font-semibold">Frequently asked questions</h2>
        <div className="divide-y">
          {faqs.data?.map((f) => (
            <details key={f._id} className="group py-3">
              <summary className="cursor-pointer list-none font-medium marker:hidden">{f.title}</summary>
              <p className="mt-2 text-sm text-muted-foreground">{f.body}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
