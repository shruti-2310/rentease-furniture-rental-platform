import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { sanitizeInput } from './middleware/sanitize';
import { errorHandler, notFound } from './middleware/error';
import { apiRouter } from './routes';
import { UPLOAD_ROOT } from './utils/storage';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // Gzip JSON and CSV responses; anything under 1 KB is sent as is.
  app.use(compression({ threshold: 1024 }));
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        cb(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);
  if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: env.relaxedLimits ? 10_000 : 600,
      // Health probes from load balancers and uptime monitors must never be throttled.
      skip: (req) => req.path === '/v1/health',
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );

  // Locally stored uploads (STORAGE_DRIVER=local). Cloudinary URLs are absolute.
  const staticOptions = {
    maxAge: '7d',
    index: false,
    dotfiles: 'deny' as const,
    // Files are only ever displayed as images: block scripts even inside SVGs.
    setHeaders: (res: express.Response) => {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  };
  app.use('/uploads', express.static(UPLOAD_ROOT, staticOptions));
  // Demo-data illustrations ship with the code (assets/demo), so a server whose disk starts empty
  // (e.g. a fresh cloud deploy) still serves the images of a database seeded elsewhere.
  app.use('/uploads/seed', express.static(path.resolve(process.cwd(), 'assets', 'demo'), staticOptions));

  app.use('/api/v1', apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
