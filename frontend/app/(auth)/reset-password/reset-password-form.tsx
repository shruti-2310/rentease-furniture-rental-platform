"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/form-field";
import { authService } from "@/services/auth";
import { applyServerErrors } from "@/lib/form-errors";
import { resetPasswordSchema, type ResetPasswordValues } from "@/validations/auth";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { password: "", confirmPassword: "" } });

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      await authService.resetPassword({ token, password });
      setDone(true);
    } catch (err) {
      setFormError(applyServerErrors(err, setError, ["password"]));
    }
  });

  if (!token) {
    return (
      <div role="alert" className="mt-8 grid gap-4 rounded-xl border bg-card p-5 text-sm">
        <p>This page needs the link from your reset email. Links work once and expire after 30 minutes.</p>
        <Button asChild className="w-fit"><Link href="/forgot-password">Get a new link</Link></Button>
      </div>
    );
  }

  if (done) {
    return (
      <div role="status" className="mt-8 grid gap-4 rounded-xl border bg-card p-5">
        <CircleCheck className="size-8 text-success" aria-hidden />
        <p className="font-medium">Password updated</p>
        <p className="text-sm text-muted-foreground">Sign in with your new password. Other devices have been signed out.</p>
        <Button asChild className="w-fit"><Link href="/login">Sign in</Link></Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 grid gap-5">
      {formError && (
        <div role="alert" className="grid gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
          {/invalid or has expired/i.test(formError) && (
            <Link href="/forgot-password" className="font-medium underline underline-offset-4">Request a new link</Link>
          )}
        </div>
      )}
      <FormField id="password" label="New password" error={errors.password?.message} hint="At least 8 characters, with a letter and a number">
        <Input id="password" type="password" autoComplete="new-password" className="h-10" aria-invalid={!!errors.password} aria-describedby="password-msg" {...register("password")} />
      </FormField>
      <FormField id="confirmPassword" label="Confirm new password" error={errors.confirmPassword?.message}>
        <Input id="confirmPassword" type="password" autoComplete="new-password" className="h-10" aria-invalid={!!errors.confirmPassword} aria-describedby="confirmPassword-msg" {...register("confirmPassword")} />
      </FormField>
      <Button type="submit" size="lg" className="h-10" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />} Update password
      </Button>
    </form>
  );
}
