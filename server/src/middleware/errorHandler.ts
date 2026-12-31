import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';
import { ZodError } from 'zod';
import { sendError } from '../utils/apiResponse';
import { AppError, type ApiErrorItem } from '../utils/appError';
import { logger, sanitizeLogPath } from '../utils/logger';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

function handlePrismaError(err: Prisma.PrismaClientKnownRequestError): {
  statusCode: number;
  message: string;
  errors: ApiErrorItem[];
} {
  switch (err.code) {
    case 'P2002': {
      const target = Array.isArray(err.meta?.target)
        ? err.meta.target.join(', ')
        : 'field';
      return {
        statusCode: 409,
        message: `A record with this ${target} already exists`,
        errors: [{ field: String(target), message: 'Already exists' }],
      };
    }
    case 'P2025':
      return {
        statusCode: 404,
        message: 'Requested record was not found',
        errors: [],
      };
    case 'P2003':
      return {
        statusCode: 400,
        message: 'Invalid reference to a related record',
        errors: [],
      };
    default:
      return {
        statusCode: 500,
        message: 'A database error occurred',
        errors: [],
      };
  }
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors,
    });
  }

  if (err instanceof ZodError) {
    const errors: ApiErrorItem[] = err.issues.map((issue) => ({
      field: issue.path.filter((p) => p !== 'body' && p !== 'query' && p !== 'params').join('.'),
      message: issue.message,
    }));
    return sendError(res, {
      statusCode: 400,
      message: 'Validation failed',
      errors,
    });
  }

  if (err instanceof TokenExpiredError) {
    return sendError(res, {
      statusCode: 401,
      message: 'Authentication token has expired',
      errors: [],
    });
  }

  if (err instanceof JsonWebTokenError) {
    return sendError(res, {
      statusCode: 401,
      message: 'Invalid authentication token',
      errors: [],
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = handlePrismaError(err);
    return sendError(res, mapped);
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return sendError(res, {
      statusCode: 400,
      message: 'Invalid database query parameters',
      errors: [],
    });
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400 &&
    'body' in err
  ) {
    return sendError(res, {
      statusCode: 400,
      message: 'Malformed JSON request body',
      errors: [],
    });
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.too.large'
  ) {
    return sendError(res, {
      statusCode: 413,
      message: 'Request payload exceeds maximum allowed size',
      errors: [],
    });
  }

  logger.error('Unhandled server error', {
    requestId: req.requestId,
    method: req.method,
    path: sanitizeLogPath(req.originalUrl),
    status: 500,
    errorName: err instanceof Error ? err.name : 'UnknownError',
    stack: err instanceof Error ? err.stack : undefined,
  });

  return sendError(res, {
    statusCode: 500,
    message: 'Internal server error',
    errors: [],
  });
}
