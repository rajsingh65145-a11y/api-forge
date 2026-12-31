import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { clearCsrfCookie, CSRF_COOKIE_NAME, issueCsrfToken } from '../middleware/csrf.middleware';
import * as authService from '../services/auth.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import { AUTH_COOKIE_NAME, getAuthCookieOptions, verifyAuthToken } from '../utils/jwt';
import type { LoginInput, RegisterInput } from '../validators/auth.validator';

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as RegisterInput;
    const { user, token } = await authService.registerUser(input);

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    issueCsrfToken(res);

    sendSuccess(res, {
      statusCode: 201,
      message: 'User registered successfully',
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as LoginInput;
    const { user, token } = await authService.loginUser(input);

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    issueCsrfToken(res);

    sendSuccess(res, {
      statusCode: 200,
      message: 'Login successful',
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  const rawToken: unknown = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof rawToken === 'string' && rawToken.length > 0) {
    try {
      const payload = verifyAuthToken(rawToken);
      if (payload.jti && prisma.revokedToken) {
        const expiresAt = payload.exp
          ? new Date(payload.exp * 1000)
          : new Date(Date.now() + 24 * 60 * 60 * 1000);
        await prisma.revokedToken.upsert({
          where: { jti: payload.jti },
          create: {
            jti: payload.jti,
            userId: payload.sub,
            expiresAt,
          },
          update: { expiresAt },
        });
      }
    } catch {
      // Token already invalid/expired; proceed with clearing cookies
    }
  }

  const cookieOptions = getAuthCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: cookieOptions.httpOnly,
    secure: cookieOptions.secure,
    sameSite: cookieOptions.sameSite,
    path: cookieOptions.path,
  });
  clearCsrfCookie(res);

  sendSuccess(res, {
    statusCode: 200,
    message: 'Logout successful',
    data: null,
  });
}

export async function me(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const user = await authService.getCurrentUser(req.user.id);
    if (!req.cookies?.[CSRF_COOKIE_NAME]) {
      issueCsrfToken(res);
    }

    sendSuccess(res, {
      statusCode: 200,
      message: 'Current user retrieved',
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export function getCsrfToken(_req: Request, res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  const csrfToken = issueCsrfToken(res);
  sendSuccess(res, {
    statusCode: 200,
    message: 'CSRF token issued',
    data: { csrfToken },
  });
}
