import type { Metadata } from "next";
import { VendorRegisterForm } from "./vendor-register-form";

export const metadata: Metadata = { title: "Become a vendor" };

export default function BecomeVendorPage() {
  return (
    <div className="w-full max-w-2xl">
      <p className="text-sm font-medium tracking-[0.18em] text-muted-foreground uppercase">For rental businesses</p>
      <h1 className="mt-2 text-3xl font-semibold">List your inventory on RentEase</h1>
      <p className="mt-2 text-muted-foreground">
        Tell us about your business. Our team reviews every application, usually within two working days. You can sign in and
        check the status at any time.
      </p>
      <VendorRegisterForm />
    </div>
  );
}
