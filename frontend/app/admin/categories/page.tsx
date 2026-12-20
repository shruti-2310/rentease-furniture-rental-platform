"use client";

import { useQuery } from "@tanstack/react-query";
import { EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { humanize } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { FormDialog, type FieldDef } from "@/components/dashboard/form-dialog";
import { ActionButton } from "@/components/dashboard/action-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface Category {
  _id: string;
  name: string;
  slug: string;
  group: string;
  description?: string;
  isVisible: boolean;
  displayOrder: number;
  children?: Category[];
}

const KEY = [["admin-categories"]];
const GROUPS = [{ value: "furniture", label: "Furniture" }, { value: "appliances", label: "Appliances" }, { value: "essentials", label: "Home essentials" }];
const EDIT_FIELDS: FieldDef[] = [
  { name: "name", label: "Name", type: "text", required: true },
  { name: "displayOrder", label: "Display order", type: "number", min: 0, hint: "Lower numbers show first" },
  { name: "description", label: "Description", type: "textarea" },
  { name: "isVisible", label: "Visible in the marketplace", type: "checkbox" },
];

function Row({ c, child }: { c: Category; child?: boolean }) {
  return (
    <li className={child ? "flex flex-wrap items-center gap-2 py-2 pl-6" : "flex flex-wrap items-center gap-2 py-2.5"}>
      <span className={child ? "text-sm" : "font-medium"}>{c.name}</span>
      <span className="text-xs text-muted-foreground">/{c.slug}</span>
      {!c.isVisible && <Badge variant="secondary"><EyeOff className="size-3" /> Hidden</Badge>}
      <div className="ml-auto flex gap-1">
        <FormDialog
          title={`Edit ${c.name}`}
          trigger={<Button size="icon-sm" variant="ghost" aria-label={`Edit ${c.name}`}><Pencil /></Button>}
          fields={EDIT_FIELDS}
          initial={{ name: c.name, displayOrder: String(c.displayOrder), description: c.description ?? "", isVisible: c.isVisible }}
          path={`/categories/${c._id}`}
          method="PATCH"
          successMessage="Category updated"
          invalidate={KEY}
        />
        <ActionButton label={<Trash2 />} size="xs" variant="ghost" method="DELETE" path={`/categories/${c._id}`} confirm={{ title: `Delete ${c.name}?`, description: "Only empty categories can be deleted. Hide it instead if products use it.", confirmLabel: "Delete" }} successMessage="Category deleted" invalidate={KEY} />
      </div>
    </li>
  );
}

export default function CategoriesPage() {
  const q = useQuery({ queryKey: ["admin-categories"], queryFn: () => api.get<Category[]>("/categories/admin/all").then((r) => r.data) });
  const groups = GROUPS.map((g) => ({ ...g, cats: (q.data ?? []).filter((c) => c.group === g.value) }));

  return (
    <>
      <PageHeader
        title="Categories"
        description="Two levels: categories and their subcategories. Subcategories inherit the group."
        actions={<FormDialog title="New category" trigger={<Button size="sm"><Plus /> Category</Button>} fields={[{ name: "name", label: "Name", type: "text", required: true }, { name: "group", label: "Group", type: "select", required: true, options: GROUPS }, ...EDIT_FIELDS.slice(1)]} initial={{ isVisible: true, displayOrder: "0" }} path="/categories" successMessage="Category created" invalidate={KEY} submitLabel="Create" />}
      />
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          {groups.map((g) => (
            <section key={g.value} className="rounded-xl border bg-card p-4">
              <h2 className="mb-1 font-heading text-base font-semibold">{g.label}</h2>
              {!q.data ? <p className="text-sm text-muted-foreground">Loading…</p> : (
                <ul className="divide-y">
                  {g.cats.map((c) => (
                    <li key={c._id}>
                      <ul>
                        <Row c={c} />
                        {c.children?.map((s) => <Row key={s._id} c={s} child />)}
                        <li className="pb-2 pl-6">
                          <FormDialog
                            title={`New subcategory in ${c.name}`}
                            trigger={<Button size="xs" variant="ghost"><Plus /> Subcategory</Button>}
                            fields={[{ name: "name", label: "Name", type: "text", required: true }, ...EDIT_FIELDS.slice(1)]}
                            initial={{ isVisible: true, displayOrder: "0" }}
                            path="/categories"
                            transform={(b) => ({ ...b, parent: c._id })}
                            successMessage="Subcategory created"
                            invalidate={KEY}
                            submitLabel="Create"
                          />
                        </li>
                      </ul>
                    </li>
                  ))}
                  {g.cats.length === 0 && <li className="py-3 text-sm text-muted-foreground">No {humanize(g.value).toLowerCase()} categories yet.</li>}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
