import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
    user: {
      findUnique: vi.fn(),
    },
    revokedToken: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    collection: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { prisma } from '../src/lib/prisma';
import { pruneExpiredRevokedTokens } from '../src/services/auth.service';
import { AUTH_COOKIE_NAME, getAuthCookieOptions, parseDurationToMs, signAuthToken } from '../src/utils/jwt';
import { logger, sanitizeLogPath } from '../src/utils/logger';

const app = createApp();

describe('Phase 7 Security Controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('JWT & Session Revocation', () => {
    it('rejects invalid and expired JWTs with 401', async () => {
      const invalidRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=not-a-valid-jwt`);
      expect(invalidRes.status).toBe(401);

      const expiredToken = jwt.sign(
        { sub: 'user-1', email: 'alice@example.com', jti: 'expired-jti' },
        env.JWT_SECRET,
        { expiresIn: '-10s' }
      );
      const expiredRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${expiredToken}`);
      expect(expiredRes.status).toBe(401);
    });

    it('issues JWTs with exp matching configured duration and matching cookie maxAge', () => {
      const token = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });
      const decoded = jwt.decode(token) as { iat?: number; exp?: number };
      const expectedMs = parseDurationToMs(env.JWT_EXPIRES_IN);
      expect(decoded.exp && decoded.iat).toBeTruthy();
      expect((decoded.exp! - decoded.iat!) * 1000).toBe(expectedMs);
      expect(getAuthCookieOptions().maxAge).toBe(expectedMs);
    });

    it('revokes JWT on logout and rejects subsequent reuse of the revoked token', async () => {
      const token = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });
      vi.mocked(prisma.revokedToken.upsert).mockResolvedValueOnce({
        id: 'rev-1',
      } as never);

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}; apiforge_csrf=csrf-1`)
        .set('X-CSRF-Token', 'csrf-1');
      expect(logoutRes.status).toBe(200);
      expect(prisma.revokedToken.upsert).toHaveBeenCalledTimes(1);

      // Reusing the logged-out JWT must be rejected
      vi.mocked(prisma.revokedToken.findUnique).mockResolvedValueOnce({
        id: 'rev-1',
      } as never);
      const reuseRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`);
      expect(reuseRes.status).toBe(401);
    });
  });

  describe('CSRF & CORS Protection', () => {
    it('rejects untrusted cross-origin requests via CORS', async () => {
      const res = await request(app)
        .get('/api/v1/health')
        .set('Origin', 'https://evil-attacker.example.com');
      expect(res.status).toBe(403);
      expect(res.body.message).toContain('CORS');
    });

    it('rejects authenticated state-changing requests with missing or invalid CSRF token', async () => {
      const token = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });

      const missingCsrf = await request(app)
        .post('/api/v1/collections')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}; apiforge_csrf=real-csrf`)
        .send({ name: 'Test' });
      expect(missingCsrf.status).toBe(403);
      expect(missingCsrf.body.message).toContain('CSRF');

      const mismatchCsrf = await request(app)
        .post('/api/v1/collections')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}; apiforge_csrf=real-csrf`)
        .set('X-CSRF-Token', 'wrong-csrf-different-length')
        .send({ name: 'Test' });
      expect(mismatchCsrf.status).toBe(403);
    });

    it('issues CSRF token via GET /api/v1/auth/csrf with Cache-Control: no-store and accepts matching header + cookie', async () => {
      const csrfRes = await request(app).get('/api/v1/auth/csrf');
      expect(csrfRes.status).toBe(200);
      expect(csrfRes.headers['cache-control']).toBe('no-store');
      const issuedToken = csrfRes.body.data.csrfToken as string;
      expect(issuedToken.length).toBeGreaterThanOrEqual(32);

      const authToken = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });
      vi.mocked(prisma.revokedToken.findUnique).mockResolvedValueOnce(null);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
      } as never);
      vi.mocked(prisma.collection.create).mockResolvedValueOnce({
        id: 'col-1',
        userId: 'user-1',
        name: 'CSRF OK',
        description: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      } as never);

      const okRes = await request(app)
        .post('/api/v1/collections')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${authToken}; apiforge_csrf=${issuedToken}`)
        .set('X-CSRF-Token', issuedToken)
        .send({ name: 'CSRF OK' });
      expect(okRes.status).toBe(201);
    });
  });

  describe('Brute-Force Rate Limiting & Resource Limits', () => {
    it('enforces auth rate limiting on repeated login attempts', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      let lastStatus = 200;
      for (let i = 0; i < 11; i++) {
        const res = await request(app)
          .post('/api/v1/auth/login')
          .set('x-test-rate-limit', 'true')
          .send({ email: 'victim@example.com', password: 'WrongPassword1' });
        lastStatus = res.status;
      }
      expect(lastStatus).toBe(429);
    });

    it('rejects excessive headers and oversized request bodies', async () => {
      const authToken = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });
      vi.mocked(prisma.revokedToken.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
      } as never);

      const tooManyHeaders = Array.from({ length: 51 }, (_, i) => ({
        key: `X-Header-${i}`,
        value: 'val',
        enabled: true,
      }));

      const headerRes = await request(app)
        .post('/api/v1/requests/execute')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${authToken}; apiforge_csrf=c1`)
        .set('X-CSRF-Token', 'c1')
        .send({
          method: 'GET',
          url: 'https://example.com',
          headers: tooManyHeaders,
        });
      expect(headerRes.status).toBe(400);

      const oversizedBody = 'a'.repeat(1024 * 1024 + 100);
      const bodyRes = await request(app)
        .post('/api/v1/requests/execute')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${authToken}; apiforge_csrf=c1`)
        .set('X-CSRF-Token', 'c1')
        .send({
          method: 'POST',
          url: 'https://example.com',
          bodyType: 'raw',
          body: oversizedBody,
        });
      expect([400, 413]).toContain(bodyRes.status);
    });
  });

  describe('Observability: Request ID & Structured Logging', () => {
    it('generates X-Request-Id when missing, preserves valid IDs, and replaces invalid ones', async () => {
      const missingRes = await request(app).get('/api/v1/health');
      expect(missingRes.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);

      const validId = 'req-trace-12345678';
      const validRes = await request(app)
        .get('/api/v1/health')
        .set('X-Request-Id', validId);
      expect(validRes.headers['x-request-id']).toBe(validId);

      const invalidRes = await request(app)
        .get('/api/v1/health')
        .set('X-Request-Id', 'bad id with spaces and $pecial chars!'.repeat(3));
      expect(invalidRes.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
    });

    it('redacts sensitive query parameters in log paths and logs unexpected 500 errors with requestId', async () => {
      const sanitized = sanitizeLogPath(
        '/api/v1/history?token=secret123&page=2&api_key=abc'
      );
      expect(sanitized).toContain('page=2');
      expect(sanitized).not.toContain('secret123');
      expect(sanitized).not.toContain('abc');

      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      vi.mocked(prisma.revokedToken.findUnique).mockRejectedValueOnce(
        new Error('Unexpected DB failure')
      );
      const authToken = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${authToken}`)
        .set('X-Request-Id', 'req-err-12345678');

      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('Unexpected DB failure');
      expect(errorSpy).toHaveBeenCalledWith(
        'Unhandled server error',
        expect.objectContaining({
          requestId: 'req-err-12345678',
          status: 500,
        })
      );
      errorSpy.mockRestore();
    });

    it('prunes expired RevokedToken records safely', async () => {
      vi.mocked(prisma.revokedToken.deleteMany).mockResolvedValueOnce({
        count: 4,
      });

      const deleted = await pruneExpiredRevokedTokens();
      expect(deleted).toBe(4);
      expect(prisma.revokedToken.deleteMany).toHaveBeenCalledWith({
        where: {
          expiresAt: {
            lt: expect.any(Date),
          },
        },
      });
    });
  });
});
