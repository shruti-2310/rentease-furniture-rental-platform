import { logger } from '../config/logger';
import { releaseExpiredHolds } from '../modules/inventory/reservation.service';
import { expireUnpaidOrders } from '../modules/orders/orders.service';
import { generateMonthlyBills, sendExpiryReminders } from '../modules/payments/billing.service';
import { autoCloseResolved } from '../modules/maintenance/maintenance.service';

/**
 * In-process scheduled jobs. Each run is idempotent, so running several API
 * instances is safe (the same work is simply skipped). For larger deployments,
 * move these to a dedicated worker.
 */
interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<number>;
}

const JOBS: Job[] = [
  { name: 'release-expired-holds', everyMs: 60_000, run: () => releaseExpiredHolds() },
  { name: 'expire-unpaid-orders', everyMs: 60_000, run: () => expireUnpaidOrders() },
  { name: 'monthly-rent-bills', everyMs: 60 * 60_000, run: () => generateMonthlyBills() },
  { name: 'rental-expiry-reminders', everyMs: 60 * 60_000, run: () => sendExpiryReminders() },
  { name: 'auto-close-resolved-tickets', everyMs: 60 * 60_000, run: () => autoCloseResolved() },
];

const timers: NodeJS.Timeout[] = [];

export function startJobs() {
  for (const job of JOBS) {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        const n = await job.run();
        if (n) logger.info({ job: job.name, affected: n }, 'Job run');
      } catch (err) {
        logger.error({ err, job: job.name }, 'Job failed');
      } finally {
        running = false;
      }
    };
    timers.push(setInterval(() => void tick(), job.everyMs));
  }
  logger.info(`Started ${JOBS.length} background jobs`);
}

export function stopJobs() {
  while (timers.length) clearInterval(timers.pop());
}
