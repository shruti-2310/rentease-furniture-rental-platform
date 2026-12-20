import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <div className="w-full max-w-md">
      <h1 className="text-3xl font-semibold">Create your account</h1>
      <p className="mt-2 text-muted-foreground">Rent furniture and appliances on flexible monthly plans.</p>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </div>
  );
}
