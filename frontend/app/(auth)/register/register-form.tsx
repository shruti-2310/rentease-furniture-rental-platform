"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { authService } from "@/services/auth";
import { ME_KEY } from "@/hooks/use-auth";
import { applyServerErrors } from "@/lib/form-errors";
import { ROLE_HOME } from "@/lib/roles";
import { registerSchema, type RegisterValues } from "@/validations/auth";

const FIELDS = ["name", "email", "phone", "password", "referralCode"] as const;

export function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      password: "",
      confirmPassword: "",
      referralCode: params.get("ref") ?? "",
      acceptTerms: false,
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await authService.register({
        name: v.name,
        email: v.email,
        password: v.password,
        phone: v.phone || undefined,
        referralCode: v.referralCode || undefined,
      });
      await qc.invalidateQueries({ queryKey: ME_KEY });
      toast.success("Welcome to RentEase! Your account is ready.");
      router.replace(ROLE_HOME.customer);
    } catch (err) {
      setFormError(applyServerErrors(err, setError, FIELDS));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 grid gap-5">
      {formError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </div>
      )}
      <FormField id="name" label="Full name" error={errors.name?.message}>
        <Input id="name" autoComplete="name" className="h-10" aria-invalid={!!errors.name} aria-describedby="name-msg" {...register("name")} />
      </FormField>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField id="email" label="Email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" className="h-10" aria-invalid={!!errors.email} aria-describedby="email-msg" {...register("email")} />
        </FormField>
        <FormField id="phone" label="Mobile" optional error={errors.phone?.message}>
          <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" className="h-10" aria-invalid={!!errors.phone} aria-describedby="phone-msg" {...register("phone")} />
        </FormField>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField id="password" label="Password" error={errors.password?.message} hint="8+ characters with a letter and a number">
          <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby="password-msg" {...register("password")} />
        </FormField>
        <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
          <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={!!errors.confirmPassword} aria-describedby="confirmPassword-msg" {...register("confirmPassword")} />
        </FormField>
      </div>
      <FormField id="referralCode" label="Referral code" optional error={errors.referralCode?.message}>
        <Input id="referralCode" className="h-10 uppercase" aria-invalid={!!errors.referralCode} aria-describedby="referralCode-msg" {...register("referralCode")} />
      </FormField>

      <Controller
        control={control}
        name="acceptTerms"
        render={({ field }) => (
          <div className="grid gap-1.5">
            <label className="flex items-start gap-3 text-sm">
              <Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} aria-invalid={!!errors.acceptTerms} className="mt-0.5" />
              <span className="text-muted-foreground">
                I agree to the RentEase rental terms and privacy policy, including how security deposits and damage charges work.
              </span>
            </label>
            {errors.acceptTerms && <p className="text-xs text-destructive" role="alert">{errors.acceptTerms.message}</p>}
          </div>
        )}
      />

      <Button type="submit" size="lg" className="h-10" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />} Create account
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
