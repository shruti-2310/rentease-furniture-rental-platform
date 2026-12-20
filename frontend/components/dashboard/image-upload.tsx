"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { apiRequest, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";

export interface UploadedImage {
  url: string;
  publicId?: string;
  alt?: string;
}

type Purpose = "products" | "categories" | "vendors" | "avatars" | "maintenance" | "deliveries" | "pickups" | "damage" | "disputes" | "packages";

/**
 * Uploads images to /uploads/images (server checks real file type, ≤5 MB each)
 * and keeps the returned URLs. Only those URLs are accepted elsewhere by the API.
 */
export function ImageUpload({ value, onChange, purpose, max = 6, label = "Add photos" }: { value: UploadedImage[]; onChange: (v: UploadedImage[]) => void; purpose: Purpose; max?: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).slice(0, max - value.length);
    const tooBig = list.find((f) => f.size > 5 * 1024 * 1024);
    if (tooBig) return toast.error(`${tooBig.name} is larger than 5 MB`);
    const fd = new FormData();
    fd.append("purpose", purpose);
    list.forEach((f) => fd.append("images", f));
    setBusy(true);
    try {
      const r = await apiRequest<UploadedImage[]>("/uploads/images", { method: "POST", body: fd });
      onChange([...value, ...r.data]);
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {value.map((img, i) => (
          <div key={img.url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src={img.url} alt={img.alt ?? ""} className="size-20 rounded-lg border object-cover" />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border bg-background shadow-sm" aria-label="Remove photo">
              <X className="size-3" />
            </button>
          </div>
        ))}
        {value.length < max && (
          <Button type="button" variant="outline" className="size-20 flex-col gap-1 text-xs" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}
            {busy ? "Uploading" : label}
          </Button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
      <p className="text-xs text-muted-foreground">JPEG, PNG or WebP · up to 5 MB each · max {max}</p>
    </div>
  );
}
