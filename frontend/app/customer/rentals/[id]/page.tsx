"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiClientError } from "@/lib/api";
import { formatDate, formatPaise } from "@/lib/format";
import { PageHeader } from "@/components/dashboard/page-header";
import { ErrorState } from "@/components/dashboard/states";
import { ActionButton } from "@/components/dashboard/action-button";
import { RentalDetail, type RentalDetailData } from "@/components/dashboard/rental-detail";
import { MockPayButton } from "@/components/dashboard/mock-pay";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const errText = (e: unknown) => (e instanceof ApiClientError ? (e.details && "issues" in e.details ? (e.details.issues as unknown as string[])[0] : e.details ? Object.values(e.details)[0]?.[0] : null) ?? e.message : "Something went wrong");

function ExtendDialog({ rentalId, onDone }: { rentalId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [months, setMonths] = useState("3");
  const quote = useQuery({
    queryKey: ["ext-quote", rentalId, months],
    queryFn: () => api.get<{ newEndDate: string; monthlyRentPaise: number; additionalRentPaise: number; monthlyWithTaxPaise: number }>(`/rentals/${rentalId}/extension-quote`, { months }).then((r) => r.data),
    enabled: open,
    retry: false,
  });
  const m = useMutation({
    mutationFn: () => api.post(`/rentals/${rentalId}/extensions`, { months: Number(months) }),
    onSuccess: () => { toast.success("Extension requested. The vendor will confirm it."); setOpen(false); onDone(); },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm">Extend rental</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Extend your rental</DialogTitle><DialogDescription>The vendor confirms the unit is free for the extra months.</DialogDescription></DialogHeader>
        <div className="grid gap-1.5"><Label>Extra months</Label>
          <Select value={months} onValueChange={setMonths}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{[1, 2, 3, 6, 9, 12].map((n) => <SelectItem key={n} value={String(n)}>{n} month{n > 1 ? "s" : ""}</SelectItem>)}</SelectContent></Select>
        </div>
        {quote.isError ? <p className="text-sm text-destructive">{errText(quote.error)}</p> : quote.data && (
          <dl className="grid gap-1 rounded-lg bg-muted p-3 text-sm">
            <div className="flex justify-between"><dt>New end date</dt><dd className="font-medium">{formatDate(quote.data.newEndDate)}</dd></div>
            <div className="flex justify-between"><dt>Monthly rent</dt><dd>{formatPaise(quote.data.monthlyRentPaise)} + GST ({formatPaise(quote.data.monthlyWithTaxPaise)})</dd></div>
            <div className="flex justify-between"><dt>Extra rent in total</dt><dd>{formatPaise(quote.data.additionalRentPaise)} + GST</dd></div>
          </dl>
        )}
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!quote.data || m.isPending} onClick={() => m.mutate()}>{m.isPending && <Loader2 className="animate-spin" />}Request extension</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ rentalId, endDate, onDone }: { rentalId: string; endDate: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => endDate.slice(0, 10));
  const [reason, setReason] = useState("");
  const quote = useQuery({
    queryKey: ["ret-quote", rentalId, date],
    queryFn: () => api.get<{ type: string; earlyReturnFeePaise: number; errors: string[] }>(`/rentals/${rentalId}/return-quote`, { date }).then((r) => r.data),
    enabled: open && /^\d{4}-\d{2}-\d{2}$/.test(date),
    retry: false,
  });
  const m = useMutation({
    mutationFn: () => api.post(`/rentals/${rentalId}/returns`, { preferredPickupDate: date, reason: reason || undefined }),
    onSuccess: () => { toast.success("Return requested. We'll confirm the pickup."); setOpen(false); onDone(); },
    onError: (e) => toast.error(errText(e)),
  });
  const q = quote.data;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Schedule return</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Return this item</DialogTitle><DialogDescription>Your deposit is refunded after pickup and inspection, minus any fees shown here.</DialogDescription></DialogHeader>
        <div className="grid gap-1.5"><Label htmlFor="ret-date">Pickup date</Label><Input id="ret-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><p className="text-xs text-muted-foreground">Rental ends {formatDate(endDate)}</p></div>
        <div className="grid gap-1.5"><Label htmlFor="ret-reason">Reason (optional)</Label><Textarea id="ret-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        {quote.isError && <p className="text-sm text-destructive">{errText(quote.error)}</p>}
        {q && (q.errors.length ? <p className="text-sm text-destructive">{q.errors[0]}</p> : (
          <p className="rounded-lg bg-muted p-3 text-sm">{q.type === "early" ? <>Early return: a fee of <strong>{formatPaise(q.earlyReturnFeePaise)}</strong> is deducted from your deposit.</> : "End-of-term return. No early-return fee."}</p>
        ))}
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!q || q.errors.length > 0 || m.isPending} onClick={() => m.mutate()}>{m.isPending && <Loader2 className="animate-spin" />}Request return</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DisputeDialog({ claimId, onDone }: { claimId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const m = useMutation({
    mutationFn: () => api.post(`/damage-claims/${claimId}/dispute`, { subject, description }),
    onSuccess: () => { toast.success("Dispute raised. An admin will review it."); setOpen(false); onDone(); },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Dispute</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Dispute the damage charge</DialogTitle><DialogDescription>Nothing is deducted while a dispute is open. An admin decides after reviewing both sides.</DialogDescription></DialogHeader>
        <div className="grid gap-1.5"><Label htmlFor="d-sub">Subject</Label><Input id="d-sub" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Damage was there at delivery" /></div>
        <div className="grid gap-1.5"><Label htmlFor="d-desc">Explain</Label><Textarea id="d-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={subject.length < 3 || description.length < 10 || m.isPending} onClick={() => m.mutate()}>{m.isPending && <Loader2 className="animate-spin" />}Raise dispute</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function MyRentalPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ["my-rental", id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<RentalDetailData>(`/rentals/${id}`).then((r) => r.data) });
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["my-rentals"] }); qc.invalidateQueries({ queryKey: ["customer-dashboard"] }); };
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;
  if (!r) return <Skeleton className="h-96 rounded-xl" />;
  const pendingBills = r.payments.filter((p) => ["pending", "failed"].includes(p.status));
  const openReturn = r.returns.find((x) => ["requested", "confirmed"].includes(x.status));
  const reviewedClaim = r.damageClaims.find((c) => ["approved", "partially_approved"].includes(c.status));

  return (
    <>
      <PageHeader title={r.product?.name ?? "Rental"} description={r.rentalNumber} />
      {pendingBills.map((b) => (
        <div key={b._id} className="mb-4 flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm"><span className="font-medium">{b.billingMonth ? `Month ${b.billingMonth} rent` : "Payment"} due {formatDate(b.dueDate)}</span> · {formatPaise(b.amountPaise)} incl. GST</p>
          <MockPayButton paymentId={b._id} amountPaise={b.amountPaise} invalidate={[key, ["customer-dashboard"]]} />
        </div>
      ))}
      {reviewedClaim && (
        <div className="mb-4 grid gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm"><span className="font-medium">Damage claim {reviewedClaim.claimNumber}:</span> an admin approved a charge of <strong>{formatPaise(reviewedClaim.approvedPaise)}</strong>. {reviewedClaim.decision?.note}</p>
          <div className="flex flex-wrap gap-2">
            <ActionButton label="Accept charge" size="sm" path={`/damage-claims/${reviewedClaim._id}/accept`} confirm={{ title: "Accept the damage charge?", description: `${formatPaise(reviewedClaim.approvedPaise)} is deducted from your deposit and the rest is refunded.`, confirmLabel: "Accept" }} successMessage="Charge accepted and deposit settled" invalidate={[key]} />
            <DisputeDialog claimId={reviewedClaim._id} onDone={refresh} />
          </div>
        </div>
      )}
      <RentalDetail
        r={r}
        hidePeople
        actions={
          <>
            {r.status === "active" && <ExtendDialog rentalId={r._id} onDone={refresh} />}
            {r.status === "active" && <ReturnDialog rentalId={r._id} endDate={r.endDate} onDone={refresh} />}
            {r.status === "extension_requested" && <ActionButton label="Cancel extension request" size="sm" variant="outline" method="DELETE" path={`/rentals/${r._id}/extensions`} successMessage="Extension request cancelled" invalidate={[key]} />}
            {r.status === "return_requested" && openReturn && <ActionButton label="Cancel return" size="sm" variant="outline" method="DELETE" path={`/rentals/${r._id}/returns`} successMessage="Return cancelled" invalidate={[key]} />}
            {["active", "extension_requested", "return_requested", "pickup_scheduled"].includes(r.status) && <Button asChild size="sm" variant="ghost"><Link href={`/customer/maintenance?new=${r._id}`}>Report a problem</Link></Button>}
          </>
        }
      />
    </>
  );
}
