import type { Metadata } from "next";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-3xl font-semibold">Forgot your password?</h1>
      <p className="mt-2 text-muted-foreground">Enter the email you sign in with. We&apos;ll send you a link to set a new password.</p>
      <ForgotPasswordForm />
    </div>
  );
}
