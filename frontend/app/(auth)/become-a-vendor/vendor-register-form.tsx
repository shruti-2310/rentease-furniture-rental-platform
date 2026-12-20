"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { BUSINESS_TYPES, VENDOR_SERVICES } from "@/lib/vendor";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { authService, locationService } from "@/services/auth";
import { ME_KEY } from "@/hooks/use-auth";
import { applyServerErrors } from "@/lib/form-errors";
import { vendorRegisterSchema, type VendorRegisterValues } from "@/validations/auth";

const FIELDS = [
  "name", "email", "phone", "password", "businessName", "businessType", "servicesOffered", "legalName", "gstin", "pan",
  "description", "line1", "line2", "city", "postalCode", "serviceAreas",
] as const;
// API nests business fields; map them back onto the flat form.
const FIELD_MAP: Record<string, string> = {
  "business.businessName": "businessName",
  "business.businessType": "businessType",
  "business.servicesOffered": "servicesOffered",
  "business.gstin": "gstin",
  "business.pan": "pan",
  "business.address.city": "city",
  "business.address.postalCode": "postalCode",
  "business.serviceAreas": "serviceAreas",
};

export function VendorRegisterForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const cities = useQuery({ queryKey: ["cities"], queryFn: locationService.cities, staleTime: 10 * 60_000 });

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<VendorRegisterValues>({
    resolver: zodResolver(vendorRegisterSchema),
    defaultValues: {
      name: "", email: "", phone: "", password: "", confirmPassword: "",
      businessName: "", businessType: undefined, servicesOffered: [], legalName: "", gstin: "", pan: "", description: "",
      line1: "", line2: "", city: "", postalCode: "", serviceAreas: [], acceptTerms: false,
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await authService.registerVendor({
        name: v.name,
        email: v.email,
        phone: v.phone,
        password: v.password,
        business: {
          businessName: v.businessName,
          businessType: v.businessType,
          servicesOffered: v.servicesOffered,
          legalName: v.legalName || undefined,
          gstin: v.gstin || undefined,
          pan: v.pan || undefined,
          description: v.description || undefined,
          address: { line1: v.line1, line2: v.line2 || undefined, city: v.city, postalCode: v.postalCode },
          serviceAreas: v.serviceAreas,
        },
      });
      await qc.invalidateQueries({ queryKey: ME_KEY });
      toast.success("Application submitted. We'll notify you once it's reviewed.");
      router.replace("/vendor");
    } catch (err) {
      setFormError(applyServerErrors(err, setError, FIELDS, FIELD_MAP));
    }
  });

  const field = (name: (typeof FIELDS)[number]) => ({
    id: name,
    "aria-invalid": !!errors[name],
    "aria-describedby": `${name}-msg`,
    ...register(name),
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 grid gap-6">
      {formError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </div>
      )}

      <fieldset className="grid gap-5">
        <legend className="mb-1 font-heading text-lg font-semibold">Your login</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="name" label="Owner / contact name" error={errors.name?.message}>
            <Input className="h-10" autoComplete="name" {...field("name")} />
          </FormField>
          <FormField id="phone" label="Mobile" error={errors.phone?.message}>
            <Input className="h-10" type="tel" inputMode="tel" autoComplete="tel" {...field("phone")} />
          </FormField>
        </div>
        <FormField id="email" label="Email" error={errors.email?.message}>
          <Input className="h-10" type="email" autoComplete="email" {...field("email")} />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="password" label="Password" error={errors.password?.message} hint="8+ characters with a letter and a number">
            <PasswordInput autoComplete="new-password" {...field("password")} />
          </FormField>
          <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
            <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={!!errors.confirmPassword} {...register("confirmPassword")} />
          </FormField>
        </div>
      </fieldset>

      <Separator />

      <fieldset className="grid gap-5">
        <legend className="mb-1 font-heading text-lg font-semibold">Business details</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="businessName" label="Business name" error={errors.businessName?.message}>
            <Input className="h-10" autoComplete="organization" {...field("businessName")} />
          </FormField>
          <FormField id="legalName" label="Registered legal name" optional error={errors.legalName?.message}>
            <Input className="h-10" {...field("legalName")} />
          </FormField>
          <FormField id="gstin" label="GSTIN" optional error={errors.gstin?.message}>
            <Input className="h-10 uppercase" placeholder="24ABCDE1234F1Z5" {...field("gstin")} />
          </FormField>
          <FormField id="pan" label="PAN" optional error={errors.pan?.message}>
            <Input className="h-10 uppercase" placeholder="ABCDE1234F" {...field("pan")} />
          </FormField>
        </div>
        <Controller
          control={control}
          name="businessType"
          render={({ field: f }) => (
            <fieldset className="grid gap-2" aria-describedby="businessType-msg">
              <legend className="mb-1 text-sm font-medium">What do you rent out?</legend>
              <RadioGroup value={f.value ?? ""} onValueChange={f.onChange} className="grid gap-2 sm:grid-cols-3" aria-invalid={!!errors.businessType}>
                {BUSINESS_TYPES.map((t) => (
                  <label key={t.value} className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                    <RadioGroupItem value={t.value} className="mt-0.5" />
                    <span><span className="block font-medium">{t.label}</span><span className="text-xs text-muted-foreground">{t.hint}</span></span>
                  </label>
                ))}
              </RadioGroup>
              {errors.businessType && <p id="businessType-msg" role="alert" className="text-xs text-destructive">{errors.businessType.message}</p>}
            </fieldset>
          )}
        />
        <Controller
          control={control}
          name="servicesOffered"
          render={({ field: f }) => (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">Services you offer <span className="font-normal text-muted-foreground">(optional, besides delivery and pickup)</span></legend>
              <div className="flex flex-wrap gap-2">
                {VENDOR_SERVICES.map((s) => (
                  <label key={s.value} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                    <Checkbox checked={f.value.includes(s.value)} onCheckedChange={(on) => f.onChange(on ? [...f.value, s.value] : f.value.filter((x) => x !== s.value))} />
                    {s.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        />
        <FormField id="description" label="About your business" optional error={errors.description?.message}>
          <Textarea rows={3} {...field("description")} />
        </FormField>
        <FormField id="line1" label="Business address" error={errors.line1?.message}>
          <Input className="h-10" autoComplete="address-line1" {...field("line1")} />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-3">
          <FormField id="line2" label="Address line 2" optional className="sm:col-span-1" error={errors.line2?.message}>
            <Input className="h-10" autoComplete="address-line2" {...field("line2")} />
          </FormField>
          <FormField id="city" label="City" error={errors.city?.message ?? (cities.isError ? "Could not load cities" : undefined)}>
            <Controller
              control={control}
              name="city"
              render={({ field: f }) => (
                <Select value={f.value} onValueChange={f.onChange} disabled={cities.isLoading}>
                  <SelectTrigger id="city" className="h-10 w-full" aria-invalid={!!errors.city}>
                    <SelectValue placeholder={cities.isLoading ? "Loading…" : "Select city"} />
                  </SelectTrigger>
                  <SelectContent>
                    {cities.data?.map((c) => (
                      <SelectItem key={c._id} value={c._id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField id="postalCode" label="PIN code" error={errors.postalCode?.message}>
            <Input className="h-10" inputMode="numeric" autoComplete="postal-code" maxLength={6} {...field("postalCode")} />
          </FormField>
        </div>

        <Controller
          control={control}
          name="serviceAreas"
          render={({ field: f }) => (
            <fieldset className="grid gap-2" aria-describedby="serviceAreas-msg">
              <legend className="text-sm font-medium">Cities you deliver to</legend>
              <div className="flex flex-wrap gap-2">
                {cities.data?.map((c) => {
                  const checked = f.value.includes(c._id);
                  return (
                    <label
                      key={c._id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(on) => f.onChange(on ? [...f.value, c._id] : f.value.filter((id) => id !== c._id))}
                      />
                      {c.name}
                    </label>
                  );
                })}
              </div>
              {errors.serviceAreas && (
                <p id="serviceAreas-msg" className="text-xs text-destructive" role="alert">
                  {errors.serviceAreas.message}
                </p>
              )}
            </fieldset>
          )}
        />
      </fieldset>

      <Controller
        control={control}
        name="acceptTerms"
        render={({ field: f }) => (
          <div className="grid gap-1.5">
            <label className="flex items-start gap-3 text-sm">
              <Checkbox checked={f.value} onCheckedChange={(c) => f.onChange(c === true)} aria-invalid={!!errors.acceptTerms} className="mt-0.5" />
              <span className="text-muted-foreground">
                I confirm these details are accurate and agree to the RentEase vendor terms, including platform commission on rentals.
              </span>
            </label>
            {errors.acceptTerms && <p className="text-xs text-destructive" role="alert">{errors.acceptTerms.message}</p>}
          </div>
        )}
      />

      <div className="flex flex-col-reverse items-center gap-4 sm:flex-row sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Already applied?{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
        <Button type="submit" size="lg" className="h-10 w-full sm:w-auto sm:px-6" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />} Submit application
        </Button>
      </div>
    </form>
  );
}
