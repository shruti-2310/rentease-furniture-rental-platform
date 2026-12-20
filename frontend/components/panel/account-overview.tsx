import { Mail, Phone, Gift } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Me } from "@/types/auth";

export function AccountOverview({ me }: { me: Me }) {
  const u = me.user;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-lg">Your account</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p className="flex items-center gap-2">
          <Mail className="size-4 text-muted-foreground" /> {u.email}
        </p>
        <p className="flex items-center gap-2">
          <Phone className="size-4 text-muted-foreground" /> {u.phone ?? <span className="text-muted-foreground">No mobile added</span>}
        </p>
        {u.referralCode && (
          <p className="flex items-center gap-2">
            <Gift className="size-4 text-muted-foreground" /> Referral code{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{u.referralCode}</code>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
