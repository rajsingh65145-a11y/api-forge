import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTx = {
  requestHistory: {
    deleteMany: vi.fn(),
  },
};

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) =>
      cb(mockTx)
    ),
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    requestHistory: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      aggregate: vi.fn(),
      groupBy: vi.fn(),
    },
  },
}));

vi.mock('../src/services/requestExecution.service', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../src/services/requestExecution.service')
    >();
  return {
    ...actual,
    executeHttpRequest: vi.fn(),
  };
});

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { executeHttpRequest } from '../src/services/requestExecution.service';
import { recordExecutionHistory } from '../src/services/history.service';
import { AppError } from '../src/utils/appError';
import {
  BINARY_BODY_FALLBACK,
  MAX_HISTORY_BODY_CHARS,
  REDACTED_VALUE,
  sanitizeHistoryBody,
  sanitizeUrl,
  truncateHistoryBody,
  UNPARSABLE_BODY_FALLBACK,
} from '../src/utils/historySanitizer';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';

const app = createApp();

function authCookieFor(userId: string, email: string): string {
  const token = signAuthToken({ sub: userId, email });
  return `${AUTH_COOKIE_NAME}=${token}; apiforge_csrf=test-csrf-token`;
}

function mockUser(userId: string, email: string, name: string) {
  vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
    id: userId,
    email,
    name,
  } as never);
}

describe('Phase 4: Request History Management & Sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Sanitization utilities', () => {
    it('redacts sensitive query params and embedded credentials in URLs', () => {
      const cleaned = sanitizeUrl(
        'https://user:pass@api.example.com/v1/data?api_key=secret123&page=2&token=abc'
      );
      expect(cleaned).not.toContain('user:pass');
      expect(cleaned).not.toContain('secret123');
      expect(cleaned).not.toContain('abc');
      expect(cleaned).toContain('page=2');
      expect(cleaned).toContain('api_key=%5BREDACTED%5D');
    });

    it('truncates oversized bodies to MAX_HISTORY_BODY_CHARS', () => {
      const oversized = 'x'.repeat(MAX_HISTORY_BODY_CHARS + 500);
      const truncated = truncateHistoryBody(oversized);
      expect(truncated.length).toBeLessThan(oversized.length);
      expect(truncated).toContain('[truncated for history storage]');
    });

    it('recursively sanitizes nested password, API key, array objects, and multiple sensitive fields while preserving normal fields', () => {
      const payload = {
        email: 'user@example.com',
        password: 'secret123',
        passwd: 'p1',
        pwd: 'p2',
        client_secret: 'cs-999',
        private_key: '-----BEGIN KEY-----',
        profile: {
          name: 'Alice',
          apiKey: 'abc123',
          api_key: 'def456',
          authorization: 'Bearer xyz',
        },
        tokens: [
          { id: 1, access_token: 'acc-1', refresh_token: 'ref-1', label: 'primary' },
          { id: 2, secret: 'sec-2', credential: 'cred-2', label: 'backup' },
        ],
      };

      const sanitizedStr = sanitizeHistoryBody(JSON.stringify(payload), {
        bodyType: 'json',
      });
      const parsed = JSON.parse(sanitizedStr);

      expect(parsed.email).toBe('user@example.com');
      expect(parsed.profile.name).toBe('Alice');
      expect(parsed.password).toBe(REDACTED_VALUE);
      expect(parsed.passwd).toBe(REDACTED_VALUE);
      expect(parsed.pwd).toBe(REDACTED_VALUE);
      expect(parsed.client_secret).toBe(REDACTED_VALUE);
      expect(parsed.private_key).toBe(REDACTED_VALUE);
      expect(parsed.profile.apiKey).toBe(REDACTED_VALUE);
      expect(parsed.profile.api_key).toBe(REDACTED_VALUE);
      expect(parsed.profile.authorization).toBe(REDACTED_VALUE);
      expect(parsed.tokens[0]).toEqual({
        id: 1,
        access_token: REDACTED_VALUE,
        refresh_token: REDACTED_VALUE,
        label: 'primary',
      });
      expect(parsed.tokens[1]).toEqual({
        id: 2,
        secret: REDACTED_VALUE,
        credential: REDACTED_VALUE,
        label: 'backup',
      });
    });

    it('sanitizes URL-encoded form bodies and multipart form-data entries', () => {
      const urlEncoded = sanitizeHistoryBody(
        'username=alice&password=secret123&grant_type=password&client_secret=cs1',
        { contentType: 'application/x-www-form-urlencoded' }
      );
      const parsedParams = new URLSearchParams(urlEncoded);
      expect(parsedParams.get('username')).toBe('alice');
      expect(parsedParams.get('grant_type')).toBe('password');
      expect(parsedParams.get('password')).toBe(REDACTED_VALUE);
      expect(parsedParams.get('client_secret')).toBe(REDACTED_VALUE);

      const formData = sanitizeHistoryBody(
        [
          { key: 'displayName', value: 'Alice', enabled: true },
          { key: 'apiKey', value: 'key-secret', enabled: true },
        ],
        { bodyType: 'form-data' }
      );
      expect(formData).toContain('Alice');
      expect(formData).not.toContain('key-secret');
      expect(formData).toContain(REDACTED_VALUE);
    });

    it('applies conservative redaction for raw text and safe fallbacks for malformed JSON or binary', () => {
      const raw = sanitizeHistoryBody(
        'user=alice password=mysecret Bearer eyJhbGciOiJIUzI1NiJ9',
        { bodyType: 'raw' }
      );
      expect(raw).toContain('user=alice');
      expect(raw).not.toContain('mysecret');
      expect(raw).not.toContain('eyJhbGciOiJIUzI1NiJ9');

      const badJson = sanitizeHistoryBody('{"password":"leak"', {
        bodyType: 'json',
      });
      expect(badJson).toBe(UNPARSABLE_BODY_FALLBACK);

      const binary = sanitizeHistoryBody('data', {
        contentType: 'application/octet-stream',
      });
      expect(binary).toBe(BINARY_BODY_FALLBACK);
    });
  });

  describe('Automatic history recording on /api/v1/requests/execute', () => {
    it('records successful execution while sanitizing secrets and response headers', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      mockUser('user-1', 'u1@example.com', 'User 1');

      vi.mocked(executeHttpRequest).mockResolvedValueOnce({
        status: 201,
        statusText: 'Created',
        headers: {
          'content-type': 'application/json',
          'set-cookie': 'session=secret-session-id',
        },
        body: {
          id: 42,
          access_token: 'resp-access-secret',
          nested: { refresh_token: 'resp-refresh-secret' },
        },
        time: 125,
        size: 9,
      });

      vi.mocked(prisma.requestHistory.create).mockResolvedValueOnce({
        id: 'hist-1',
      } as never);

      const res = await request(app)
        .post('/api/v1/requests/execute')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({
          method: 'POST',
          url: 'https://api.example.com/users?token=topsecret',
          headers: [
            { key: 'Authorization', value: 'Bearer my-jwt-secret', enabled: true },
            { key: 'X-Custom', value: 'public-val', enabled: true },
          ],
          params: [
            { key: 'api_key', value: 'key-999', enabled: true },
            { key: 'limit', value: '10', enabled: true },
          ],
          bodyType: 'json',
          body: '{"email":"alice@example.com","password":"req-body-password","profile":{"apiKey":"req-body-apikey"}}',
          auth: { type: 'bearer', token: 'my-bearer-secret' },
        });

      expect(res.status).toBe(200);
      // Verify live response returned to caller is NOT altered
      expect(res.body.data.body.access_token).toBe('resp-access-secret');
      // Verify external request input passed to executeHttpRequest was NOT altered
      expect(vi.mocked(executeHttpRequest).mock.calls[0][0].body).toContain(
        'req-body-password'
      );

      expect(prisma.requestHistory.create).toHaveBeenCalledTimes(1);

      const createData = vi.mocked(prisma.requestHistory.create).mock.calls[0][0].data;
      expect(createData.userId).toBe('user-1');
      expect(createData.authType).toBe('bearer');
      expect(createData.success).toBe(true);
      expect(createData.status).toBe(201);
      expect(createData.url).not.toContain('topsecret');
      expect(JSON.stringify(createData)).not.toContain('my-jwt-secret');
      expect(JSON.stringify(createData)).not.toContain('my-bearer-secret');
      expect(JSON.stringify(createData)).not.toContain('key-999');
      expect(JSON.stringify(createData)).not.toContain('secret-session-id');
      expect(JSON.stringify(createData)).not.toContain('req-body-password');
      expect(JSON.stringify(createData)).not.toContain('req-body-apikey');
      expect(JSON.stringify(createData)).not.toContain('resp-access-secret');
      expect(JSON.stringify(createData)).not.toContain('resp-refresh-secret');
      expect(JSON.parse(String(createData.body))).toEqual({
        email: 'alice@example.com',
        password: REDACTED_VALUE,
        profile: { apiKey: REDACTED_VALUE },
      });
      expect(JSON.parse(String(createData.responseBody))).toEqual({
        id: 42,
        access_token: REDACTED_VALUE,
        nested: { refresh_token: REDACTED_VALUE },
      });
      expect(createData.headers).toEqual([
        { key: 'Authorization', value: REDACTED_VALUE, enabled: true },
        { key: 'X-Custom', value: 'public-val', enabled: true },
      ]);
      expect(createData.responseHeaders).toEqual({
        'content-type': 'application/json',
        'set-cookie': REDACTED_VALUE,
      });
    });

    it('records non-2xx responses as executed history entries', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      mockUser('user-1', 'u1@example.com', 'User 1');

      vi.mocked(executeHttpRequest).mockResolvedValueOnce({
        status: 404,
        statusText: 'Not Found',
        headers: { 'content-type': 'text/plain' },
        body: 'Not Found',
        time: 40,
        size: 9,
      });
      vi.mocked(prisma.requestHistory.create).mockResolvedValueOnce({
        id: 'hist-404',
      } as never);

      const res = await request(app)
        .post('/api/v1/requests/execute')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ method: 'GET', url: 'https://api.example.com/missing' });

      expect(res.status).toBe(200);
      const createData = vi.mocked(prisma.requestHistory.create).mock.calls[0][0].data;
      expect(createData.status).toBe(404);
      expect(createData.success).toBe(true);
    });

    it('records timeout and network failure entries with errorCategory', async () => {
      await recordExecutionHistory({
        userId: 'user-1',
        input: {
          method: 'GET',
          url: 'https://slow.example.com',
          headers: [],
          params: [],
          bodyType: 'none',
          body: null,
          timeout: 1000,
          followRedirects: true,
        },
        error: new AppError('Target server timed out after 1000 ms', 504),
        elapsedMs: 1002,
      });

      const timeoutData = vi.mocked(prisma.requestHistory.create).mock.calls[0][0].data;
      expect(timeoutData.success).toBe(false);
      expect(timeoutData.status).toBeNull();
      expect(timeoutData.errorCategory).toBe('timeout');

      await recordExecutionHistory({
        userId: 'user-1',
        input: {
          method: 'GET',
          url: 'https://down.example.com',
          headers: [],
          params: [],
          bodyType: 'none',
          body: null,
          timeout: 5000,
          followRedirects: true,
        },
        error: new AppError('Failed to connect to target server', 502),
        elapsedMs: 35,
      });

      const netData = vi.mocked(prisma.requestHistory.create).mock.calls[1][0].data;
      expect(netData.success).toBe(false);
      expect(netData.errorCategory).toBe('network_error');
    });
  });

  describe('History endpoints, filtering, stats, and ownership', () => {
    it('rejects unauthenticated requests', async () => {
      expect((await request(app).get('/api/v1/history')).status).toBe(401);
      expect((await request(app).get('/api/v1/history/stats')).status).toBe(401);
      expect((await request(app).delete('/api/v1/history')).status).toBe(401);
    });

    it('lists history with pagination, search, method, status, success, and date filters', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();

      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.requestHistory.findMany).mockResolvedValueOnce([
        {
          id: 'hist-1',
          method: 'GET',
          url: 'https://api.example.com/users',
          bodyType: 'none',
          authType: 'bearer',
          status: 200,
          statusText: 'OK',
          timeMs: 95,
          sizeBytes: 120,
          success: true,
          errorCategory: null,
          error: null,
          executedAt: now,
        },
      ] as never);
      vi.mocked(prisma.requestHistory.count).mockResolvedValueOnce(1);

      const res = await request(app)
        .get('/api/v1/history')
        .query({
          page: '1',
          limit: '10',
          search: 'users',
          method: 'GET',
          status: '200',
          success: 'true',
          from: '2026-01-01T00:00:00.000Z',
          to: '2027-01-01T00:00:00.000Z',
          sortBy: 'timeMs',
          sortOrder: 'asc',
        })
        .set('Cookie', cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      });

      const findCall = vi.mocked(prisma.requestHistory.findMany).mock.calls[0][0];
      expect(findCall?.where?.userId).toBe('user-1');
      expect(findCall?.where?.method).toBe('GET');
      expect(findCall?.where?.status).toBe(200);
      expect(findCall?.where?.success).toBe(true);
      expect(findCall?.orderBy).toEqual({ timeMs: 'asc' });
    });

    it('retrieves history details with rerunConfig and requiresAuthReentry without secrets', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();
      mockUser('user-1', 'u1@example.com', 'User 1');

      vi.mocked(prisma.requestHistory.findFirst).mockResolvedValueOnce({
        id: 'hist-1',
        userId: 'user-1',
        method: 'POST',
        url: 'https://api.example.com/posts',
        params: [],
        headers: [{ key: 'Authorization', value: REDACTED_VALUE, enabled: true }],
        bodyType: 'json',
        body: '{"title":"hi"}',
        authType: 'bearer',
        status: 201,
        statusText: 'Created',
        responseHeaders: { 'content-type': 'application/json' },
        responseBody: '{"id":1}',
        timeMs: 110,
        sizeBytes: 8,
        success: true,
        errorCategory: null,
        error: null,
        executedAt: now,
      } as never);

      const res = await request(app)
        .get('/api/v1/history/hist-1')
        .set('Cookie', cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.entry.rerunConfig).toMatchObject({
        method: 'POST',
        url: 'https://api.example.com/posts',
        authType: 'bearer',
        requiresAuthReentry: true,
      });
    });

    it('deletes single entry, clears all user history, and enforces ownership', async () => {
      const user1Cookie = authCookieFor('user-1', 'u1@example.com');
      const user2Cookie = authCookieFor('user-2', 'u2@example.com');

      // Cross-user access blocked with 404
      mockUser('user-2', 'u2@example.com', 'User 2');
      vi.mocked(prisma.requestHistory.findFirst).mockResolvedValueOnce(null);
      const crossRes = await request(app)
        .get('/api/v1/history/hist-1')
        .set('Cookie', user2Cookie);
      expect(crossRes.status).toBe(404);

      // Single delete
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.requestHistory.findFirst).mockResolvedValueOnce({
        id: 'hist-1',
      } as never);
      vi.mocked(prisma.requestHistory.delete).mockResolvedValueOnce({
        id: 'hist-1',
      } as never);
      const delRes = await request(app)
        .delete('/api/v1/history/hist-1')
        .set('Cookie', user1Cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(delRes.status).toBe(200);

      // Clear all history
      mockUser('user-1', 'u1@example.com', 'User 1');
      mockTx.requestHistory.deleteMany.mockResolvedValueOnce({ count: 5 });
      const clearRes = await request(app)
        .delete('/api/v1/history')
        .set('Cookie', user1Cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(clearRes.status).toBe(200);
      expect(clearRes.body.data.deletedCount).toBe(5);
    });

    it('returns history statistics scoped to the authenticated user', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      mockUser('user-1', 'u1@example.com', 'User 1');

      vi.mocked(prisma.requestHistory.aggregate).mockResolvedValueOnce({
        _count: { _all: 10 },
        _avg: { timeMs: 142.4 },
      } as never);
      vi.mocked(prisma.requestHistory.count).mockResolvedValueOnce(8);
      vi.mocked(prisma.requestHistory.groupBy)
        .mockResolvedValueOnce([
          { method: 'GET', _count: { _all: 7 } },
          { method: 'POST', _count: { _all: 3 } },
        ] as never)
        .mockResolvedValueOnce([
          { status: 200, _count: { _all: 6 } },
          { status: 201, _count: { _all: 2 } },
        ] as never);

      const res = await request(app)
        .get('/api/v1/history/stats')
        .set('Cookie', cookie);

      expect(res.status).toBe(200);
      expect(res.body.data.stats).toEqual({
        totalRequests: 10,
        successfulRequests: 8,
        failedRequests: 2,
        averageResponseTimeMs: 142,
        methodDistribution: { GET: 7, POST: 3 },
        statusDistribution: { '200': 6, '201': 2 },
      });
    });
  });
});
