"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/form-field";
import { authService } from "@/services/auth";
import { applyServerErrors } from "@/lib/form-errors";
import { forgotPasswordSchema, type ForgotPasswordValues } from "@/validations/auth";

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: "" } });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      await authService.forgotPassword(email);
      setSentTo(email);
    } catch (err) {
      setFormError(applyServerErrors(err, setError, ["email"]));
    }
  });

  if (sentTo) {
    // The API answers the same way whether or not the account exists, and so does this message.
    return (
      <div role="status" className="mt-8 grid gap-4 rounded-xl border bg-card p-5">
        <MailCheck className="size-8 text-primary" aria-hidden />
        <p className="font-medium">Check your inbox</p>
        <p className="text-sm text-muted-foreground">
          If an account exists for <strong className="text-foreground">{sentTo}</strong>, we&apos;ve sent a reset link. It works once and expires in 30 minutes. Check spam if you don&apos;t see it.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href="/login">Back to sign in</Link></Button>
          <Button variant="ghost" onClick={() => setSentTo(null)}>Use another email</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 grid gap-5">
      {formError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </div>
      )}
      <FormField id="email" label="Email" error={errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" className="h-10" aria-invalid={!!errors.email} aria-describedby="email-msg" {...register("email")} />
      </FormField>
      <Button type="submit" size="lg" className="h-10" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />} Send reset link
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
