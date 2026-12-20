"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatPaise } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/**
 * Payment step for the development MOCK gateway. It never pretends to be real:
 * the dialog says so plainly and the API marks the payment as simulated.
 * A real gateway would replace this with its hosted checkout.
 */
export function MockPayButton({
  paymentId, amountPaise, label = "Pay now", invalidate = [], onDone, size = "sm",
}: {
  paymentId: string;
  amountPaise: number;
  label?: string;
  invalidate?: unknown[][];
  onDone?: (ok: boolean) => void;
  size?: "sm" | "default" | "lg";
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const m = useMutation({
    mutationFn: (outcome: "success" | "failure") => api.post<{ payment: { status: string } }>(`/payments/${paymentId}/mock/confirm`, { outcome }),
    onSuccess: async (r) => {
      const ok = r.data.payment.status === "successful";
      if (ok) toast.success("Payment recorded (simulated, no money moved)");
      else toast.error("Payment failed (simulated). You can try again.");
      setOpen(false);
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
      onDone?.(ok);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : "Payment could not be completed"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size={size}>{label}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FlaskConical className="size-5 text-warning" aria-hidden /> Test payment</DialogTitle>
          <DialogDescription>
            RentEase is running with a <strong>simulated payment gateway</strong>. No card is charged and no real money moves. Choose an outcome to continue testing.
          </DialogDescription>
        </DialogHeader>
        <p className="rounded-lg bg-muted px-3 py-3 text-center"><span className="block text-xs text-muted-foreground">Amount</span><span className="font-heading text-2xl font-semibold">{formatPaise(amountPaise, true)}</span></p>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" disabled={m.isPending} onClick={() => m.mutate("failure")}>Simulate failure</Button>
          <Button disabled={m.isPending} onClick={() => m.mutate("success")}>{m.isPending && <Loader2 className="animate-spin" />}Simulate successful payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
