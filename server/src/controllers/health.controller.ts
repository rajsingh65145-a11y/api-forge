import type { Request, Response } from 'express';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { sendError, sendSuccess } from '../utils/apiResponse';

export function getHealth(_req: Request, res: Response): void {
  sendSuccess(res, {
    statusCode: 200,
    message: 'APIForge server is alive',
    data: {
      status: 'ok',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
}

export async function getReadiness(_req: Request, res: Response): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    sendSuccess(res, {
      statusCode: 200,
      message: 'APIForge server is ready',
      data: {
        status: 'ready',
        database: 'connected',
        timestamp: new Date().toISOString(),
      },
    });
  } catch {
    sendError(res, {
      statusCode: 503,
      message: 'Service unavailable',
      errors: [],
    });
  }
}
