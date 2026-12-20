"use client";

import { useMutation } from "@tanstack/react-query";
import { Loader2, MailWarning } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { authService } from "@/services/auth";

/** Shown in every panel until the account's email is confirmed. Signing in still works without it. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const resend = useMutation({
    mutationFn: () => authService.resendVerification(),
    onSuccess: () => toast.success(`Verification link sent to ${email}`),
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : "Could not send the link. Please try again."),
  });
  return (
    <div role="region" aria-label="Email verification" className="border-b bg-warning/10">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm sm:px-6">
        <MailWarning className="size-4 shrink-0 text-warning" aria-hidden />
        <p className="min-w-0 flex-1">
          Please verify <strong>{email}</strong> so order updates and receipts reach you. Check your inbox for the link.
        </p>
        <Button size="sm" variant="outline" disabled={resend.isPending || resend.isSuccess} onClick={() => resend.mutate()}>
          {resend.isPending && <Loader2 className="animate-spin" />}
          {resend.isSuccess ? "Link sent" : "Resend link"}
        </Button>
      </div>
    </div>
  );
}
