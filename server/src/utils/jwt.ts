import crypto from 'node:crypto';
import type { CookieOptions } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import type { JwtPayload } from '../types/auth';

export const AUTH_COOKIE_NAME = 'apiforge_token';

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(duration.trim());
  if (!match) {
    return 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

export function signAuthToken(payload: Omit<JwtPayload, 'jti' | 'exp'>): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    jwtid: crypto.randomUUID(),
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.email !== 'string'
  ) {
    throw new jwt.JsonWebTokenError('Invalid token payload');
  }
  return {
    sub: decoded.sub,
    email: decoded.email,
    jti: typeof decoded.jti === 'string' ? decoded.jti : undefined,
    exp: typeof decoded.exp === 'number' ? decoded.exp : undefined,
  };
}

export function resolveCookieSameSite(): 'strict' | 'lax' | 'none' {
  if (env.COOKIE_SAME_SITE) {
    return env.COOKIE_SAME_SITE;
  }
  return env.NODE_ENV === 'production' ? 'strict' : 'lax';
}

export function getAuthCookieOptions(
  maxAgeMs = parseDurationToMs(env.JWT_EXPIRES_IN)
): CookieOptions {
  const isProduction = env.NODE_ENV === 'production';
  const sameSite = resolveCookieSameSite();
  return {
    httpOnly: true,
    secure: isProduction || sameSite === 'none',
    sameSite,
    path: '/',
    maxAge: maxAgeMs,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}
