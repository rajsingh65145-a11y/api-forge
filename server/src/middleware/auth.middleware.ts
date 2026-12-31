import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/appError';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/jwt';

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token: unknown = req.cookies?.[AUTH_COOKIE_NAME];
    if (typeof token !== 'string' || token.length === 0) {
      throw new AppError('Authentication required', 401);
    }

    const payload = verifyAuthToken(token);

    if (payload.jti && prisma.revokedToken) {
      const revoked = await prisma.revokedToken.findUnique({
        where: { jti: payload.jti },
        select: { id: true },
      });
      if (revoked) {
        throw new AppError('Authentication session has been revoked', 401);
      }
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    if (!user) {
      throw new AppError('Authentication required', 401);
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
