"use client";

import { CouponManager } from "@/components/dashboard/coupon-manager";

export default function AdminCouponsPage() {
  return <CouponManager endpoint="/admin/coupons" queryKey="admin-coupons" title="Coupons & offers" description="Platform-wide promotions. Referral coupons are created automatically and not listed here." />;
}
