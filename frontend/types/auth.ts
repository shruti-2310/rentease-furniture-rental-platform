export type Role = "customer" | "vendor" | "delivery" | "admin";
export type VendorStatus = "pending" | "approved" | "rejected" | "suspended";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  status: "active" | "suspended" | "pending";
  avatarUrl: string | null;
  referralCode: string | null;
  preferredCity: string | null;
  emailVerified: boolean;
  notificationPrefs?: { email: boolean; inApp: boolean };
  createdAt?: string;
}

export interface VendorSummary {
  id: string;
  businessName: string;
  slug: string;
  status: VendorStatus;
  rejectionReason: string | null;
}

export interface Me {
  user: User;
  vendor: VendorSummary | null;
}

export interface City {
  _id: string;
  name: string;
  slug: string;
  parent?: { _id: string; name: string };
  deliveryAvailable: boolean;
}
