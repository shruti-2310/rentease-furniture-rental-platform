import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

// Typed loosely so the dev-only package is never required in production builds.
let memoryServer: { getUri(): string; stop(): Promise<boolean> } | null = null;

/**
 * Connects to MongoDB. When MONGODB_URI is empty outside production, an in-memory
 * replica set is started so multi-document transactions (used for inventory
 * reservations and payments) work without a local MongoDB install.
 */
export async function connectDB(): Promise<void> {
  let uri = env.MONGODB_URI;
  if (!uri) {
    if (env.isProd) throw new Error('MONGODB_URI is required in production');
    const { MongoMemoryReplSet } = await import('mongodb-memory-server');
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    memoryServer = replSet;
    uri = replSet.getUri('rentease');
    logger.warn('MONGODB_URI not set: using an IN-MEMORY MongoDB replica set. Data will be lost on restart.');
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  // Wait until every collection and index exists. Otherwise the first transaction on a
  // fresh database can race collection creation and fail with a "catalog changes" error.
  await import('../models');
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  logger.info('MongoDB connected');
}

/** True when running against the throwaway in-memory database. */
export function isInMemoryDB(): boolean {
  return memoryServer !== null;
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
