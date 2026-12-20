import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmail } from "./verify-email";

export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

export default function VerifyEmailPage() {
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-3xl font-semibold">Verify your email</h1>
      <Suspense>
        <VerifyEmail />
      </Suspense>
    </div>
  );
}
