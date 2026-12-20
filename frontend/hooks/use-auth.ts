"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiClientError } from "@/lib/api";
import { authService } from "@/services/auth";

export const ME_KEY = ["auth", "me"] as const;

/** Current session. `data` is null when signed out (401), never a thrown error. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await authService.me();
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) return null;
        throw err;
      }
    },
    staleTime: 60_000,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: authService.logout,
    onSuccess: () => {
      qc.clear();
      router.replace("/login");
      router.refresh();
    },
    onError: () => toast.error("Could not sign out. Please try again."),
  });
}
