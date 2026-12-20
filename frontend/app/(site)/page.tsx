import Link from "next/link";
import { CalendarRange, PackageCheck, Search, ShieldCheck, Sparkles, Truck, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoryGrid, Faqs, NewArrivals, PackagesStrip, PopularProducts, Recommended, Testimonials } from "@/components/site/home-sections";

const STEPS = [
  { icon: Search, title: "Pick what you need", body: "Choose furniture or appliances and a plan from 3 to 24 months." },
  { icon: CalendarRange, title: "Choose a delivery slot", body: "Pay the first month and a refundable deposit online." },
  { icon: Truck, title: "We deliver and install", body: "Verified staff set everything up at your door." },
  { icon: PackageCheck, title: "Extend or return", body: "Extend anytime, or book a pickup when you move." },
];

const BENEFITS = [
  { icon: Wrench, title: "Free maintenance", body: "Something stops working? Raise a request and a technician visits at no cost." },
  { icon: ShieldCheck, title: "Refundable deposit", body: "Held separately from rent and returned after a fair, photo-documented inspection." },
  { icon: Sparkles, title: "Cleaned and checked", body: "Every item is sanitised and quality-checked before it reaches you." },
  { icon: CalendarRange, title: "Flexible tenure", body: "Longer plans cost less per month. Extend or return early as your plans change." },
];

export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden border-b bg-secondary/40">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <div className="relative z-10">
            <p className="text-sm font-medium tracking-[0.2em] text-primary uppercase">Rent Smart. Live Better.</p>
            <h1 className="mt-3 font-heading text-4xl leading-tight font-semibold text-balance sm:text-5xl lg:text-6xl">Everything you need. Without buying it.</h1>
            <p className="mt-4 max-w-xl text-lg text-muted-foreground">Rent premium furniture and appliances on flexible monthly plans. Move in, live comfortably, and return whenever you&apos;re ready.</p>
            <form action="/products" role="search" className="mt-8 flex max-w-xl gap-2 rounded-full border bg-card p-1.5 shadow-sm">
              <label className="relative flex-1">
                <span className="sr-only">Search products</span>
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input name="q" type="search" placeholder="Try “queen bed” or “split AC”" className="h-10 w-full rounded-full bg-transparent pr-3 pl-9 text-sm outline-none" />
              </label>
              <Button type="submit" className="h-10 rounded-full px-5">Search</Button>
            </form>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button asChild variant="outline" className="rounded-full"><Link href="/products?group=furniture">Furniture</Link></Button>
              <Button asChild variant="outline" className="rounded-full"><Link href="/products?group=appliances">Appliances</Link></Button>
              <Button asChild variant="outline" className="rounded-full"><Link href="/packages">Room packages</Link></Button>
            </div>
          </div>
          <div className="relative hidden lg:block" aria-hidden>
            <svg viewBox="0 0 400 360" className="w-full text-primary">
              <path d="M40 360V170a160 160 0 0 1 320 0v190" fill="currentColor" opacity="0.92" />
              <path d="M90 360V180a110 110 0 0 1 220 0v180" fill="none" stroke="var(--sage)" strokeWidth="2" />
              <path d="M140 360V190a60 60 0 0 1 120 0v170" fill="none" stroke="var(--beige)" strokeWidth="2" opacity="0.7" />
              <g fill="var(--beige)">
                <rect x="118" y="262" width="164" height="44" rx="12" />
                <rect x="108" y="236" width="40" height="70" rx="12" />
                <rect x="252" y="236" width="40" height="70" rx="12" />
                <rect x="138" y="214" width="124" height="52" rx="12" opacity="0.85" />
                <rect x="126" y="306" width="10" height="20" rx="3" />
                <rect x="264" y="306" width="10" height="20" rx="3" />
              </g>
            </svg>
            <ul className="absolute inset-x-0 bottom-6 mx-auto flex w-fit flex-col gap-2">
              {["Plans from 3 to 24 months", "Free maintenance", "Doorstep delivery & setup"].map((t) => (
                <li key={t} className="rounded-full bg-card px-4 py-1.5 text-sm font-medium shadow-sm">{t}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <CategoryGrid />
      <Recommended />
      <PopularProducts />

      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6" aria-labelledby="how-h">
        <h2 id="how-h" className="font-heading text-2xl font-semibold sm:text-3xl">How renting works</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
              <span className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary"><s.icon className="size-5" aria-hidden /></span>
                <span className="text-sm font-semibold text-muted-foreground">Step {i + 1}</span>
              </span>
              <span className="font-medium">{s.title}</span>
              <span className="text-sm text-muted-foreground">{s.body}</span>
            </li>
          ))}
        </ol>
      </section>

      <PackagesStrip />
      <NewArrivals />

      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6" aria-labelledby="why-h">
        <h2 id="why-h" className="font-heading text-2xl font-semibold sm:text-3xl">Why rent with RentEase</h2>
        <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map((b) => (
            <li key={b.title} className="grid content-start gap-2">
              <b.icon className="size-6 text-primary" aria-hidden />
              <span className="font-medium">{b.title}</span>
              <span className="text-sm text-muted-foreground">{b.body}</span>
            </li>
          ))}
        </ul>
      </section>

      <Testimonials />
      <Faqs />

      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col items-start gap-4 rounded-3xl bg-primary p-8 text-primary-foreground sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <div>
            <h2 className="font-heading text-2xl font-semibold sm:text-3xl">Have furniture or appliances to rent out?</h2>
            <p className="mt-2 text-primary-foreground/80">List your inventory, we bring the customers, deliveries and payments.</p>
          </div>
          <Button asChild size="lg" variant="secondary"><Link href="/become-a-vendor">Become a vendor</Link></Button>
        </div>
      </section>
    </>
  );
}
