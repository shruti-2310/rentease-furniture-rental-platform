"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useMe, ME_KEY } from "@/hooks/use-auth";
import { ProfilePage } from "@/components/dashboard/shared-pages";
import { FormDialog } from "@/components/dashboard/form-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

function Preferences() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (prefs: { email?: boolean; inApp?: boolean }) => api.patch("/users/me", { notificationPrefs: prefs }),
    onSuccess: async () => { toast.success("Preferences saved"); await qc.invalidateQueries({ queryKey: ME_KEY }); },
    onError: () => toast.error("Could not save preferences"),
  });
  const prefs = me?.user.notificationPrefs ?? { email: true, inApp: true };
  return (
    <section className="grid gap-4 rounded-xl border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-semibold">Personal details</h2>
        <FormDialog
          title="Edit personal details"
          trigger={<Button size="sm" variant="outline">Edit</Button>}
          fields={[{ name: "name", label: "Full name", type: "text", required: true }, { name: "phone", label: "Mobile", type: "tel" }]}
          initial={{ name: me?.user.name ?? "", phone: me?.user.phone ?? "" }}
          path="/users/me"
          method="PATCH"
          successMessage="Details saved"
          invalidate={[ME_KEY as unknown as unknown[]]}
        />
      </div>
      <div className="grid gap-3">
        <h3 className="text-sm font-semibold">Notifications</h3>
        <div className="flex items-center justify-between gap-4"><Label htmlFor="pref-email">Email me about orders, rent reminders and repairs</Label><Switch id="pref-email" checked={prefs.email} onCheckedChange={(c) => save.mutate({ email: c })} /></div>
        <div className="flex items-center justify-between gap-4"><Label htmlFor="pref-app">Show in-app notifications</Label><Switch id="pref-app" checked={prefs.inApp} onCheckedChange={(c) => save.mutate({ inApp: c })} /></div>
      </div>
    </section>
  );
}

export default function CustomerProfilePage() {
  return <ProfilePage extra={<Preferences />} />;
}
