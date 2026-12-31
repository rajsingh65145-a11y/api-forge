import crypto from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/appError';
import { AUTH_COOKIE_NAME, parseDurationToMs, resolveCookieSameSite } from '../utils/jwt';

export const CSRF_COOKIE_NAME = 'apiforge_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_EXEMPT_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
]);

export function getCsrfCookieOptions(): CookieOptions {
  const isProduction = env.NODE_ENV === 'production';
  const sameSite = resolveCookieSameSite();
  return {
    httpOnly: false,
    secure: isProduction || sameSite === 'none',
    sameSite,
    path: '/',
    maxAge: parseDurationToMs(env.JWT_EXPIRES_IN),
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export function issueCsrfToken(res: Response): string {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions());
  return token;
}

export function clearCsrfCookie(res: Response): void {
  const opts = getCsrfCookieOptions();
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    path: opts.path,
    ...(opts.domain ? { domain: opts.domain } : {}),
  });
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireCsrf(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const requestPath = `${req.baseUrl}${req.path}`.replace(/\/+$/, '');
  if (CSRF_EXEMPT_PATHS.has(requestPath)) {
    next();
    return;
  }

  // Only enforce CSRF when cookie-based auth is present (unauthenticated requests fail 401 in requireAuth)
  const hasAuthCookie =
    typeof req.cookies?.[AUTH_COOKIE_NAME] === 'string' &&
    req.cookies[AUTH_COOKIE_NAME].length > 0;

  if (!hasAuthCookie) {
    next();
    return;
  }

  const cookieToken: unknown = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get(CSRF_HEADER_NAME);

  if (
    typeof cookieToken !== 'string' ||
    cookieToken.length === 0 ||
    typeof headerToken !== 'string' ||
    headerToken.length === 0 ||
    !timingSafeMatch(cookieToken, headerToken)
  ) {
    next(new AppError('Invalid or missing CSRF token', 403));
    return;
  }

  next();
}
