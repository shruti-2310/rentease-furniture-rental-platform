"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleAlert, Loader2 } from "lucide-react";
import { api } from "@/lib/api";

interface Health {
  status: string;
  db: "connected" | "disconnected";
  time: string;
}

/** Development scaffold check: confirms the frontend → API → MongoDB chain is wired. */
export function SystemStatus() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health").then((r) => r.data),
  });

  if (isLoading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Checking API…
      </p>
    );

  if (isError)
    return (
      <p className="flex items-center gap-2 text-sm text-destructive">
        <CircleAlert className="size-4" /> API unreachable: {(error as Error).message}
      </p>
    );

  return (
    <p className="flex items-center gap-2 text-sm text-success">
      <CircleCheck className="size-4" /> API {data?.status} · database {data?.db}
    </p>
  );
}
