import type { NextFunction, Request, Response } from 'express';
import { performance } from 'node:perf_hooks';
import { env } from '../config/env';
import { logger, sanitizeLogPath } from '../utils/logger';

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (env.NODE_ENV === 'test') {
    next();
    return;
  }

  const startTime = performance.now();

  res.on('finish', () => {
    const durationMs = Math.max(1, Math.round(performance.now() - startTime));
    logger.info('HTTP request completed', {
      requestId: req.requestId,
      method: req.method,
      path: sanitizeLogPath(req.originalUrl),
      status: res.statusCode,
      durationMs,
    });
  });

  next();
}
