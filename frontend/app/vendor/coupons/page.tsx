"use client";

import { CouponManager } from "@/components/dashboard/coupon-manager";

export default function VendorCouponsPage() {
  return <CouponManager endpoint="/vendor/coupons" queryKey="vendor-coupons" title="Coupons" description="Discounts on your own products only. The platform never funds these." />;
}
