import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Set a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-3xl font-semibold">Set a new password</h1>
      <p className="mt-2 text-muted-foreground">Choose a password you don&apos;t use anywhere else. You&apos;ll be signed out of all other devices.</p>
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
