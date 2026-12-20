import { Check } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const POINTS = [
  "Flexible plans from 3 to 24 months",
  "Free maintenance during your rental",
  "Refundable deposit, tracked separately from rent",
  "Delivery and installation by verified staff",
];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Logo className="text-primary-foreground [&_rect]:fill-primary-foreground [&_path]:stroke-primary" />
        <div className="relative z-10 max-w-md">
          <p className="font-heading text-4xl leading-tight font-medium xl:text-5xl">Move in light. Live comfortably.</p>
          <ul className="mt-8 grid gap-3 text-primary-foreground/85">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-5 place-items-center rounded-full bg-primary-foreground/15">
                  <Check className="size-3.5" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-sm text-primary-foreground/60">Serving Ahmedabad and Gandhinagar</p>
        {/* Decorative arches */}
        <svg className="pointer-events-none absolute -right-24 -bottom-24 size-[520px] opacity-[0.12]" viewBox="0 0 200 200" aria-hidden="true">
          <path d="M20 200V90a80 80 0 0 1 160 0v110" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M45 200V95a55 55 0 0 1 110 0v105" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M70 200v-100a30 30 0 0 1 60 0v100" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </aside>

      <main className="flex flex-col">
        <header className="flex items-center justify-between px-4 py-4 sm:px-8">
          <Logo className="lg:invisible" />
          <ThemeToggle />
        </header>
        <div className="flex flex-1 items-center justify-center px-4 pt-4 pb-12 sm:px-8">{children}</div>
      </main>
    </div>
  );
}
