"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState, ErrorState } from "@/components/dashboard/states";
import { FormDialog, type FieldDef } from "@/components/dashboard/form-dialog";
import { ActionButton } from "@/components/dashboard/action-button";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Block { _id: string; kind: string; key: string; title?: string; body?: string; displayOrder: number; isPublished: boolean; meta?: Record<string, unknown> }
const KINDS = [
  { value: "faq", label: "FAQs", hint: "Question as title, answer as body" },
  { value: "testimonial", label: "Testimonials", hint: "Name/area as title, quote as body" },
  { value: "banner", label: "Banners", hint: "Homepage promotional banners" },
  { value: "page", label: "Pages", hint: "Terms, privacy and other static pages" },
];
const KEY = ["admin-cms"];
const FIELDS: FieldDef[] = [
  { name: "title", label: "Title", type: "text", required: true, full: true },
  { name: "body", label: "Body", type: "textarea", required: true },
  { name: "displayOrder", label: "Display order", type: "number", min: 0 },
  { name: "isPublished", label: "Published", type: "checkbox" },
];

export default function ContentPage() {
  const [kind, setKind] = useState("faq");
  const q = useQuery({ queryKey: [...KEY, kind], queryFn: () => api.get<Block[]>("/admin/content/cms", { kind }).then((r) => r.data) });
  const meta = KINDS.find((k) => k.value === kind)!;
  return (
    <>
      <PageHeader
        title="Website content"
        description="Copy shown on the public website."
        actions={
          <FormDialog
            title={`New ${meta.label.slice(0, -1).toLowerCase()}`}
            description={meta.hint}
            trigger={<Button size="sm"><Plus /> Add</Button>}
            fields={[{ name: "key", label: "Key", type: "text", required: true, hint: "Lowercase identifier, e.g. deposit-refund" }, ...FIELDS]}
            initial={{ isPublished: true, displayOrder: String(q.data?.length ?? 0) }}
            path="/admin/content/cms"
            transform={(b) => ({ ...b, kind })}
            successMessage="Content added"
            invalidate={[KEY]}
            submitLabel="Add"
          />
        }
      />
      <Tabs value={kind} onValueChange={setKind} className="mb-4">
        <TabsList>{KINDS.map((k) => <TabsTrigger key={k.value} value={k.value}>{k.label}</TabsTrigger>)}</TabsList>
      </Tabs>
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : q.data.length === 0 ? <div className="rounded-xl border bg-card"><EmptyState title={`No ${meta.label.toLowerCase()} yet`} description={meta.hint} /></div> : (
        <ul className="grid gap-3">
          {q.data.map((b) => (
            <li key={b._id} className="flex gap-3 rounded-xl border bg-card p-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{b.title}{!b.isPublished && <StatusBadge status="draft" label="Unpublished" />}<span className="text-xs font-normal text-muted-foreground">{b.key}</span></p>
                <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{b.body}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <FormDialog title="Edit" trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit"><Pencil /></Button>} fields={FIELDS} initial={{ title: b.title ?? "", body: b.body ?? "", displayOrder: String(b.displayOrder), isPublished: b.isPublished }} path={`/admin/content/cms/${b._id}`} method="PATCH" successMessage="Content updated" invalidate={[KEY]} />
                <ActionButton label={<Trash2 />} size="xs" variant="ghost" method="DELETE" path={`/admin/content/cms/${b._id}`} confirm={{ title: "Delete this item?", confirmLabel: "Delete" }} successMessage="Content deleted" invalidate={[KEY]} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
