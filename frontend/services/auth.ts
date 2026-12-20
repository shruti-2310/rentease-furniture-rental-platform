import { api } from "@/lib/api";
import type { City, Me, User } from "@/types/auth";

export const authService = {
  me: () => api.get<Me>("/auth/me").then((r) => r.data),
  login: (body: { email: string; password: string }) => api.post<{ user: User }>("/auth/login", body).then((r) => r.data.user),
  register: (body: { name: string; email: string; phone?: string; password: string; referralCode?: string }) =>
    api.post<{ user: User }>("/auth/register", body).then((r) => r.data.user),
  registerVendor: (body: unknown) => api.post<{ user: User; vendorStatus: string }>("/auth/vendor-register", body).then((r) => r.data),
  logout: () => api.post<{ loggedOut: boolean }>("/auth/logout"),
  changePassword: (body: { currentPassword: string; newPassword: string }) => api.post("/auth/change-password", body),
  forgotPassword: (email: string) => api.post<{ message: string }>("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (body: { token: string; password: string }) => api.post("/auth/reset-password", body),
  verifyEmail: (token: string) => api.post<{ verified: boolean; email: string }>("/auth/verify-email", { token }).then((r) => r.data),
  resendVerification: () => api.post<{ sent: boolean }>("/auth/resend-verification"),
};

export const locationService = {
  cities: () => api.get<City[]>("/service-areas/cities").then((r) => r.data),
};
