import { z } from "zod";

/** Mirrors backend rules so users get instant feedback; the API re-validates everything. */
export const emailField = z.string().trim().min(1, "Email is required").email("Enter a valid email");
export const phoneField = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"));
export const passwordField = z
  .string()
  .min(8, "At least 8 characters")
  .max(72, "At most 72 characters")
  .regex(/[A-Za-z]/, "Include at least one letter")
  .regex(/\d/, "Include at least one number");
export const pinField = z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit PIN code");

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Password is required"),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailField });
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({ password: passwordField, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name").max(100),
    email: emailField,
    phone: z.union([z.literal(""), phoneField]),
    password: passwordField,
    confirmPassword: z.string(),
    referralCode: z.string().trim().max(20),
    acceptTerms: z.boolean().refine((v) => v, "Please accept the terms to continue"),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
export type RegisterValues = z.infer<typeof registerSchema>;

const gstinRe = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const panRe = /^[A-Z]{5}\d{4}[A-Z]$/;

export const vendorRegisterSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your full name").max(100),
    email: emailField,
    phone: phoneField,
    password: passwordField,
    confirmPassword: z.string(),
    businessName: z.string().trim().min(2, "Enter your business name").max(120),
    businessType: z.enum(["furniture", "appliances", "both"], { error: "Choose what you rent out" }),
    servicesOffered: z.array(z.enum(["installation", "assembly", "repair", "relocation", "cleaning"])),
    legalName: z.string().trim().max(160),
    gstin: z.string().trim().toUpperCase().refine((v) => v === "" || gstinRe.test(v), "Invalid GSTIN (e.g. 24ABCDE1234F1Z5)"),
    pan: z.string().trim().toUpperCase().refine((v) => v === "" || panRe.test(v), "Invalid PAN (e.g. ABCDE1234F)"),
    description: z.string().trim().max(2000),
    line1: z.string().trim().min(3, "Enter your business address").max(200),
    line2: z.string().trim().max(200),
    city: z.string().min(1, "Select a city"),
    postalCode: pinField,
    serviceAreas: z.array(z.string()).min(1, "Select at least one city you serve"),
    acceptTerms: z.boolean().refine((v) => v, "Please accept the vendor terms to continue"),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
export type VendorRegisterValues = z.infer<typeof vendorRegisterSchema>;
