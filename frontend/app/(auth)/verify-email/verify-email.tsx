"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/auth";
import { ApiClientError } from "@/lib/api";
import { ME_KEY, useMe } from "@/hooks/use-auth";
import { ROLE_HOME } from "@/lib/roles";

type State = { kind: "working" } | { kind: "done"; email: string } | { kind: "error"; message: string };

export function VerifyEmail() {
  const token = useSearchParams().get("token") ?? "";
  const qc = useQueryClient();
  const me = useMe();
  const [state, setState] = useState<State>(token ? { kind: "working" } : { kind: "error", message: "This page needs the link from your verification email." });
  // A link is single-use, so make sure it is sent once even if the effect runs twice.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    authService
      .verifyEmail(token)
      .then((r) => {
        setState({ kind: "done", email: r.email });
        void qc.invalidateQueries({ queryKey: ME_KEY });
      })
      .catch((e) => setState({ kind: "error", message: e instanceof ApiClientError ? e.message : "Something went wrong. Please try again." }));
  }, [token, qc]);

  const home = me.data ? ROLE_HOME[me.data.user.role] : null;

  if (state.kind === "working") {
    return <p role="status" className="mt-8 flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Confirming your email…</p>;
  }
  if (state.kind === "done") {
    return (
      <div role="status" className="mt-8 grid gap-4 rounded-xl border bg-card p-5">
        <CircleCheck className="size-8 text-success" aria-hidden />
        <p className="font-medium">Email verified</p>
        <p className="text-sm text-muted-foreground"><strong className="text-foreground">{state.email}</strong> is confirmed. Order updates and receipts will go here.</p>
        <Button asChild className="w-fit"><Link href={home ?? "/login"}>{home ? "Go to your dashboard" : "Sign in"}</Link></Button>
      </div>
    );
  }
  return (
    <div role="alert" className="mt-8 grid gap-4 rounded-xl border bg-card p-5">
      <CircleAlert className="size-8 text-destructive" aria-hidden />
      <p className="font-medium">We couldn&apos;t verify this link</p>
      <p className="text-sm text-muted-foreground">{state.message} Links expire after 24 hours, and only the newest one works.</p>
      <p className="text-sm text-muted-foreground">
        {home ? "Send yourself a new link from the banner on your dashboard." : "Sign in to send yourself a new link."}
      </p>
      <Button asChild className="w-fit"><Link href={home ?? "/login"}>{home ? "Go to your dashboard" : "Sign in"}</Link></Button>
    </div>
  );
}
