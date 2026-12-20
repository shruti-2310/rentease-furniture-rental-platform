import { env } from './src/config/env';
import { logger } from './src/config/logger';
import { connectDB, disconnectDB, isInMemoryDB } from './src/config/db';
import { createApp } from './src/app';
import { ensureBaseData } from './src/scripts/bootstrap';
import { ensureDevAccounts } from './src/scripts/dev-accounts';
import { seedDemoData } from './src/scripts/seed';
import { startJobs, stopJobs } from './src/jobs';

async function main() {
  await connectDB();
  await ensureBaseData();
  // Development-only convenience: the in-memory DB starts empty on every boot.
  if (isInMemoryDB() && !env.isProd) {
    await ensureDevAccounts();
    if (env.SEED_DEMO === 'true') await seedDemoData();
  }

  const app = createApp();
  startJobs();
  const server = app.listen(env.PORT, () => logger.info(`RentEase API listening on http://localhost:${env.PORT}`));

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    stopJobs();
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
