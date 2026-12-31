import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { requireCsrf } from './middleware/csrf.middleware';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimiter';
import { requestIdMiddleware } from './middleware/requestId.middleware';
import { requestLogger } from './middleware/requestLogger';
import v1Routes from './routes';
import { AppError } from './utils/appError';

function parseAllowedOrigins(rawClientUrl: string): Set<string> {
  return new Set(
    rawClientUrl
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0 && origin !== '*')
  );
}

export function createApp(): express.Application {
  const app = express();
  const allowedOrigins = parseAllowedOrigins(env.CLIENT_URL);

  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(requestLogger);
  app.use(helmet());

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow non-browser / same-origin requests without Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError('Origin not allowed by CORS policy', 403));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', apiRateLimiter);
  app.use('/api/v1', requireCsrf, v1Routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
