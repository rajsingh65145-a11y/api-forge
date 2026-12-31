import type { Response } from 'express';
import type { ApiErrorItem } from './appError';

interface SuccessResponseOptions<T> {
  statusCode?: number;
  message?: string;
  data?: T;
}

interface ErrorResponseOptions {
  statusCode?: number;
  message?: string;
  errors?: ApiErrorItem[];
}

export function sendSuccess<T>(
  res: Response,
  { statusCode = 200, message = 'Request successful', data }: SuccessResponseOptions<T>
): Response {
  return res.status(statusCode).json({
    success: true,
    message,
    data: data ?? null,
  });
}

export function sendError(
  res: Response,
  { statusCode = 500, message = 'Something went wrong', errors = [] }: ErrorResponseOptions
): Response {
  return res.status(statusCode).json({
    success: false,
    message,
    errors,
  });
}
