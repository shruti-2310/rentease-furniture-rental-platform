"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";

export type FieldDef =
  | { name: string; label: string; type: "text" | "email" | "tel" | "password" | "date"; required?: boolean; placeholder?: string; hint?: string; full?: boolean }
  | { name: string; label: string; type: "textarea"; required?: boolean; placeholder?: string; hint?: string; full?: boolean }
  | { name: string; label: string; type: "number"; required?: boolean; min?: number; max?: number; step?: number; hint?: string; full?: boolean }
  /** Entered in rupees, sent as integer paise. */
  | { name: string; label: string; type: "money"; required?: boolean; hint?: string; full?: boolean }
  /** Entered as a percentage, sent as basis points. */
  | { name: string; label: string; type: "percent"; required?: boolean; hint?: string; full?: boolean }
  | { name: string; label: string; type: "select"; options: Array<{ value: string; label: string }>; required?: boolean; hint?: string; full?: boolean }
  | { name: string; label: string; type: "checkbox"; hint?: string; full?: boolean };

type Values = Record<string, string | boolean>;

interface FormDialogProps {
  title: string;
  description?: string;
  trigger: ReactNode;
  fields: FieldDef[];
  /** Initial values in display units (rupees, percent). */
  initial?: Values;
  path: string;
  method?: "POST" | "PATCH" | "PUT";
  submitLabel?: string;
  successMessage: string;
  invalidate?: unknown[][];
  /** Adjust the body before sending (e.g. nest fields). */
  transform?: (body: Record<string, unknown>) => Record<string, unknown>;
  onDone?: (data: unknown) => void;
}

function toBody(fields: FieldDef[], v: Values) {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = v[f.name];
    if (f.type === "checkbox") body[f.name] = Boolean(raw);
    else if (raw === "" || raw === undefined) continue;
    else if (f.type === "number") body[f.name] = Number(raw);
    else if (f.type === "money") body[f.name] = Math.round(Number(raw) * 100);
    else if (f.type === "percent") body[f.name] = Math.round(Number(raw) * 100);
    else body[f.name] = typeof raw === "string" ? raw.trim() : raw;
  }
  return body;
}

/**
 * Generic create/edit dialog. The API validates everything; its field errors are
 * shown under the matching inputs, and success is only reported after the API confirms.
 */
export function FormDialog({ title, description, trigger, fields, initial = {}, path, method = "POST", submitLabel = "Save", successMessage, invalidate = [], transform, onDone }: FormDialogProps) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const m = useMutation({
    mutationFn: () => {
      const body = toBody(fields, values);
      return apiRequest(path, { method, body: transform ? transform(body) : body });
    },
    onSuccess: async (r) => {
      toast.success(successMessage);
      setOpen(false);
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
      onDone?.(r.data);
    },
    onError: (e) => {
      if (e instanceof ApiClientError && e.details) {
        const fe: Record<string, string> = {};
        for (const [k, msgs] of Object.entries(e.details)) {
          const key = fields.find((f) => k === f.name || k.endsWith(`.${f.name}`) || k.startsWith(`${f.name}.`))?.name;
          if (key && Array.isArray(msgs)) fe[key] = msgs[0];
        }
        setErrors(fe);
        setFormError(Object.keys(fe).length ? null : e.message);
      } else setFormError(e instanceof ApiClientError ? e.message : "Something went wrong");
    },
  });

  const set = (name: string, value: string | boolean) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: "" }));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setValues(initial);
          setErrors({});
          setFormError(null);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const missing = fields.filter((f) => f.type !== "checkbox" && "required" in f && f.required && !String(values[f.name] ?? "").trim());
            if (missing.length) return setErrors(Object.fromEntries(missing.map((f) => [f.name, "Required"])));
            m.mutate();
          }}
          className="grid gap-4"
        >
          {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => {
              const id = `fd-${f.name}`;
              const err = errors[f.name];
              const value = values[f.name];
              const wrap = cn("grid gap-1.5", (f.full || f.type === "textarea") && "sm:col-span-2");
              if (f.type === "checkbox") {
                return (
                  <label key={f.name} className={cn("flex items-start gap-2 text-sm", "sm:col-span-2")}>
                    <Checkbox checked={Boolean(value)} onCheckedChange={(c) => set(f.name, c === true)} className="mt-0.5" />
                    <span>{f.label}{f.hint && <span className="block text-xs text-muted-foreground">{f.hint}</span>}</span>
                  </label>
                );
              }
              return (
                <div key={f.name} className={wrap}>
                  <Label htmlFor={id}>
                    {f.label}
                    {f.type === "money" && <span className="ml-1 font-normal text-muted-foreground">(₹)</span>}
                    {f.type === "percent" && <span className="ml-1 font-normal text-muted-foreground">(%)</span>}
                    {!("required" in f && f.required) && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
                  </Label>
                  {f.type === "textarea" ? (
                    <Textarea id={id} rows={4} value={String(value ?? "")} onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} aria-invalid={!!err} />
                  ) : f.type === "select" ? (
                    <Select value={String(value ?? "")} onValueChange={(v) => set(f.name, v)}>
                      <SelectTrigger id={id} className="w-full" aria-invalid={!!err}><SelectValue placeholder="Choose…" /></SelectTrigger>
                      <SelectContent>{f.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={id}
                      type={f.type === "money" || f.type === "percent" ? "number" : f.type}
                      inputMode={f.type === "money" || f.type === "percent" || f.type === "number" ? "decimal" : undefined}
                      step={f.type === "money" ? "0.01" : f.type === "percent" ? "0.01" : f.type === "number" ? (f.step ?? 1) : undefined}
                      min={f.type === "number" ? f.min : f.type === "money" || f.type === "percent" ? 0 : undefined}
                      max={f.type === "number" ? f.max : f.type === "percent" ? 100 : undefined}
                      value={String(value ?? "")}
                      onChange={(e) => set(f.name, e.target.value)}
                      placeholder={"placeholder" in f ? f.placeholder : undefined}
                      aria-invalid={!!err}
                      aria-describedby={`${id}-msg`}
                    />
                  )}
                  {(err || f.hint) && <p id={`${id}-msg`} className={cn("text-xs", err ? "text-destructive" : "text-muted-foreground")}>{err || f.hint}</p>}
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={m.isPending}>Cancel</Button>
            <Button type="submit" disabled={m.isPending}>{m.isPending && <Loader2 className="animate-spin" />}{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
