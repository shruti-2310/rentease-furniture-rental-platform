import { Router } from 'express';
import mongoose from 'mongoose';
import { sendSuccess } from './utils/response';
import { authRouter } from './modules/auth/auth.routes';
import { addressesRouter, usersRouter } from './modules/users/users.routes';
import { serviceAreasRouter } from './modules/service-areas/service-areas.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { uploadsRouter } from './modules/uploads/uploads.routes';
import { categoriesRouter } from './modules/catalog/categories.routes';
import { adminProductsRouter, publicProductsRouter, vendorProductsRouter } from './modules/catalog/products.routes';
import { adminVendorsRouter, publicVendorsRouter, vendorSelfRouter } from './modules/vendors/vendors.routes';
import { pricingRouter, publicAvailabilityRouter, vendorInventoryRouter } from './modules/inventory/inventory.routes';
import { adminTimeSlotsRouter, timeSlotsRouter } from './modules/timeslots/timeslots.routes';
import { adminCouponsRouter, myCouponsRouter, vendorCouponsRouter } from './modules/coupons/coupons.routes';
import { cartRouter } from './modules/cart/cart.routes';
import { vendorStaffRouter, adminStaffRouter } from './modules/staff/staff.routes';
import { adminRentalsRouter, customerClaimsRouter, customerRentalsRouter, vendorRentalsRouter } from './modules/rentals/rentals.routes';
import { deliveryStaffRouter } from './modules/deliveries/delivery-staff.routes';
import { adminMaintenanceRouter, customerMaintenanceRouter, technicianMaintenanceRouter, vendorMaintenanceRouter } from './modules/maintenance/maintenance.routes';
import { adminReviewsRouter, recommendationsRouter, reviewsRouter, vendorReviewsRouter, wishlistRouter } from './modules/engagement/engagement.routes';
import { adminPackagesRouter, packagesRouter } from './modules/packages/packages.routes';
import { adminContentRouter, contentRouter } from './modules/platform/content.routes';
import { adminDashboardRouter, adminReportsRouter, adminToolsRouter, customerDashboardRouter, deliveryDashboardRouter, vendorDashboardRouter, vendorReportsRouter } from './modules/dashboards/dashboards.routes';
import { adminOrdersRouter, checkoutRouter, ordersRouter, paymentsRouter, vendorBookingsRouter } from './modules/orders/orders.routes';
import { e2eRouter } from './modules/e2e/e2e.routes';
import { env } from './config/env';

/** Mounts every module router under /api/v1. Modules are added phase by phase. */
export const apiRouter = Router();

// Browser E2E runs only (see docs/TESTING.md); the env loader refuses this flag in production.
if (env.E2E_TEST_HOOKS === 'true') apiRouter.use('/__e2e__', e2eRouter);

apiRouter.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    time: new Date().toISOString(),
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/addresses', addressesRouter);
apiRouter.use('/service-areas', serviceAreasRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/uploads', uploadsRouter);
apiRouter.use('/categories', categoriesRouter);
apiRouter.use('/products', publicAvailabilityRouter);
apiRouter.use('/products', publicProductsRouter);
apiRouter.use('/pricing', pricingRouter);
apiRouter.use('/time-slots', timeSlotsRouter);
apiRouter.use('/coupons', myCouponsRouter);
apiRouter.use('/cart', cartRouter);
apiRouter.use('/checkout', checkoutRouter);
apiRouter.use('/orders', ordersRouter);
apiRouter.use('/payments', paymentsRouter);
apiRouter.use('/rentals', customerRentalsRouter);
apiRouter.use('/damage-claims', customerClaimsRouter);

apiRouter.use('/maintenance', customerMaintenanceRouter);
apiRouter.use('/reviews', reviewsRouter);
apiRouter.use('/wishlist', wishlistRouter);
apiRouter.use('/recommendations', recommendationsRouter);
apiRouter.use('/packages', packagesRouter);
apiRouter.use('/content', contentRouter);
apiRouter.use('/customer/dashboard', customerDashboardRouter);

// Delivery staff panel (technicians use the same accounts)
apiRouter.use('/delivery/maintenance', technicianMaintenanceRouter);
apiRouter.use('/delivery/dashboard', deliveryDashboardRouter);
apiRouter.use('/delivery', deliveryStaffRouter);
apiRouter.use('/vendors', publicVendorsRouter);

// Vendor workspace
apiRouter.use('/vendor/profile', vendorSelfRouter);
apiRouter.use('/vendor/products', vendorProductsRouter);
apiRouter.use('/vendor/inventory', vendorInventoryRouter);
apiRouter.use('/vendor/coupons', vendorCouponsRouter);
apiRouter.use('/vendor/bookings', vendorBookingsRouter);
apiRouter.use('/vendor/staff', vendorStaffRouter);
apiRouter.use('/vendor/maintenance', vendorMaintenanceRouter);
apiRouter.use('/vendor/reviews', vendorReviewsRouter);
apiRouter.use('/vendor/dashboard', vendorDashboardRouter);
apiRouter.use('/vendor/reports', vendorReportsRouter);
// Mounted last: its auth middleware runs for every remaining /vendor/* path.
apiRouter.use('/vendor', vendorRentalsRouter);

// Super admin
apiRouter.use('/admin/vendors', adminVendorsRouter);
apiRouter.use('/admin/products', adminProductsRouter);
apiRouter.use('/admin/coupons', adminCouponsRouter);
apiRouter.use('/admin/time-slots', adminTimeSlotsRouter);
apiRouter.use('/admin/orders', adminOrdersRouter);
apiRouter.use('/admin/staff', adminStaffRouter);
apiRouter.use('/admin/maintenance', adminMaintenanceRouter);
apiRouter.use('/admin/reviews', adminReviewsRouter);
apiRouter.use('/admin/packages', adminPackagesRouter);
apiRouter.use('/admin/content', adminContentRouter);
apiRouter.use('/admin/dashboard', adminDashboardRouter);
apiRouter.use('/admin/reports', adminReportsRouter);
apiRouter.use('/admin', adminToolsRouter);
apiRouter.use('/admin', adminRentalsRouter);
