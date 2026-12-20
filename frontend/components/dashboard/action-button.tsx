"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ApiClientError, apiRequest } from "@/lib/api";

type Variant = "default" | "outline" | "secondary" | "ghost" | "destructive";

interface ActionButtonProps {
  label: ReactNode;
  /** API path to call. The request body is { reason } when a reason is asked for, plus `body`. */
  path: string;
  method?: "POST" | "PATCH" | "DELETE" | "PUT";
  body?: Record<string, unknown>;
  confirm?: { title: string; description?: string; confirmLabel?: string };
  /** Ask for a reason in the dialog; "required" blocks confirming without one. */
  reason?: "optional" | "required";
  reasonLabel?: string;
  successMessage: string;
  /** Query keys to refresh afterwards. */
  invalidate?: unknown[][];
  variant?: Variant;
  size?: "default" | "sm" | "xs";
  onDone?: (data: unknown) => void;
  disabled?: boolean;
}

/**
 * A button that performs one API action, optionally behind a confirmation dialog
 * (with a reason field), shows the server's own error message on failure and
 * refreshes the given queries on success. Never reports success unless the API did.
 */
export function ActionButton({
  label, path, method = "POST", body, confirm, reason, reasonLabel = "Reason", successMessage, invalidate = [], variant = "default", size = "sm", onDone, disabled,
}: ActionButtonProps) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const m = useMutation({
    mutationFn: () => apiRequest<unknown>(path, { method, body: { ...(body ?? {}), ...(reason && text.trim() ? { reason: text.trim() } : {}) } }),
    onSuccess: async (r) => {
      toast.success(successMessage);
      setOpen(false);
      setText("");
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
      onDone?.(r.data);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? (e.details && Object.values(e.details)[0]?.[0]) || e.message : "Something went wrong"),
  });

  const button = (
    <Button variant={variant} size={size} disabled={disabled || m.isPending} onClick={confirm ? undefined : () => m.mutate()}>
      {m.isPending && <Loader2 className="animate-spin" />}
      {label}
    </Button>
  );
  if (!confirm) return button;

  const blocked = reason === "required" && text.trim().length < 3;
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>{button}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
          {confirm.description && <AlertDialogDescription>{confirm.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {reason && (
          <div className="grid gap-1.5">
            <Label htmlFor="action-reason">
              {reasonLabel}
              {reason === "optional" && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
            </Label>
            <Textarea id="action-reason" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={m.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={blocked || m.isPending}
            onClick={(e) => {
              e.preventDefault(); // keep the dialog open until the request finishes
              m.mutate();
            }}
            className={variant === "destructive" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
          >
            {m.isPending && <Loader2 className="animate-spin" />}
            {confirm.confirmLabel ?? "Confirm"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
