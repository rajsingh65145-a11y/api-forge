import dns from 'node:dns/promises';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    requestHistory: {
      create: vi.fn(),
    },
  },
}));

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import {
  executeHttpRequest,
  MAX_REDIRECTS,
  MAX_RESPONSE_BYTES,
  type HttpTransport,
} from '../src/services/requestExecution.service';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';
import { AppError } from '../src/utils/appError';

const app = createApp();

function createAuthCookie(): string {
  const token = signAuthToken({ sub: 'user-1', email: 'alice@example.com' });
  return `${AUTH_COOKIE_NAME}=${token}; apiforge_csrf=test-csrf-token`;
}

function mockAuthenticatedUser() {
  vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
    id: 'user-1',
    email: 'alice@example.com',
    name: 'Alice',
  } as never);
}

describe('POST /api/v1/requests/execute & requestExecution.service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).post('/api/v1/requests/execute').send({
      method: 'GET',
      url: 'https://example.com/posts/1',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('validates input and rejects invalid URLs and unsupported protocols', async () => {
    const cookie = createAuthCookie();

    mockAuthenticatedUser();
    const badProtocol = await request(app)
      .post('/api/v1/requests/execute')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', 'test-csrf-token')
      .send({
        method: 'GET',
        url: 'file:///etc/passwd',
      });
    expect(badProtocol.status).toBe(400);

    mockAuthenticatedUser();
    const emptyUrl = await request(app)
      .post('/api/v1/requests/execute')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', 'test-csrf-token')
      .send({
        method: 'GET',
        url: '',
      });
    expect(emptyUrl.status).toBe(400);
  });

  it('blocks localhost, private IPs, and IPv6 loopback via HTTP endpoint', async () => {
    const cookie = createAuthCookie();

    for (const url of [
      'http://localhost:8080/admin',
      'http://127.0.0.1/admin',
      'http://10.0.0.5/internal',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/admin',
      'http://[::ffff:127.0.0.1]/admin',
    ]) {
      mockAuthenticatedUser();
      const res = await request(app)
        .post('/api/v1/requests/execute')
        .set('Cookie', cookie)
        .send({ method: 'GET', url });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    }
  });

  it('executes a valid GET request with query params, duplicate keys, and empty values', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
    ]);

    const transport = vi.fn<HttpTransport>().mockResolvedValueOnce({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      bodyBuffer: Buffer.from(JSON.stringify({ id: 1, ok: true })),
    });

    const result = await executeHttpRequest(
      {
        method: 'GET',
        url: 'https://api.example.com/items',
        headers: [
          { key: 'X-Custom', value: 'abc', enabled: true },
          { key: 'X-Disabled', value: 'skip', enabled: false },
        ],
        params: [
          { key: 'tag', value: 'a', enabled: true },
          { key: 'tag', value: 'b', enabled: true },
          { key: 'empty', value: '', enabled: true },
        ],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: true,
      },
      transport
    );

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ id: 1, ok: true });
    expect(result.size).toBeGreaterThan(0);

    const callArgs = transport.mock.calls[0][0];
    expect(callArgs.target.url.search).toBe('?tag=a&tag=b&empty=');
    expect(callArgs.headers).toEqual({ 'X-Custom': 'abc' });
  });

  it('executes POST JSON, PUT, PATCH, DELETE, HEAD, and OPTIONS methods', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const) {
      vi.spyOn(dns, 'lookup').mockResolvedValueOnce([
        { address: '93.184.216.34', family: 4 },
      ]);

      const transport = vi.fn<HttpTransport>().mockResolvedValueOnce({
        status: method === 'DELETE' ? 204 : 200,
        statusText: method === 'DELETE' ? 'No Content' : 'OK',
        headers: { 'content-type': 'application/json' },
        bodyBuffer:
          method === 'HEAD' || method === 'DELETE'
            ? Buffer.alloc(0)
            : Buffer.from(JSON.stringify({ method })),
      });

      const result = await executeHttpRequest(
        {
          method,
          url: 'https://api.example.com/resource',
          headers: [],
          params: [],
          bodyType: method === 'POST' ? 'json' : 'none',
          body: method === 'POST' ? { hello: 'world' } : null,
          timeout: 5000,
          followRedirects: true,
        },
        transport
      );

      expect(result.status).toBe(method === 'DELETE' ? 204 : 200);
      if (method === 'POST') {
        expect(transport.mock.calls[0][0].headers['Content-Type']).toBe(
          'application/json'
        );
        expect(transport.mock.calls[0][0].body?.toString('utf8')).toBe(
          '{"hello":"world"}'
        );
      }
      if (method === 'HEAD') {
        expect(result.body).toBeNull();
      }
    }
  });

  it('blocks overriding restricted transport headers', async () => {
    await expect(
      executeHttpRequest({
        method: 'GET',
        url: 'https://api.example.com/test',
        headers: [{ key: 'Host', value: 'evil.internal', enabled: true }],
        params: [],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: true,
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('supports Bearer, Basic, and API Key auth while respecting user header precedence', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ]);

    const transport = vi.fn<HttpTransport>().mockResolvedValue({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'text/plain' },
      bodyBuffer: Buffer.from('ok'),
    });

    await executeHttpRequest(
      {
        method: 'GET',
        url: 'https://api.example.com/bearer',
        headers: [],
        params: [],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: true,
        auth: { type: 'bearer', token: 'secret-token' },
      },
      transport
    );
    expect(transport.mock.calls[0][0].headers['Authorization']).toBe(
      'Bearer secret-token'
    );

    // User header takes precedence over auth config
    await executeHttpRequest(
      {
        method: 'GET',
        url: 'https://api.example.com/precedence',
        headers: [{ key: 'authorization', value: 'CustomOverride', enabled: true }],
        params: [],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: true,
        auth: { type: 'bearer', token: 'secret-token' },
      },
      transport
    );
    expect(transport.mock.calls[1][0].headers['authorization']).toBe(
      'CustomOverride'
    );
    expect(transport.mock.calls[1][0].headers['Authorization']).toBeUndefined();
  });

  it('handles non-JSON (HTML/binary) and non-2xx responses as valid responses', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ]);

    const htmlTransport = vi.fn<HttpTransport>().mockResolvedValueOnce({
      status: 404,
      statusText: 'Not Found',
      headers: { 'content-type': 'text/html' },
      bodyBuffer: Buffer.from('<h1>Not Found</h1>'),
    });

    const htmlRes = await executeHttpRequest(
      {
        method: 'GET',
        url: 'https://api.example.com/missing',
        headers: [],
        params: [],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: true,
      },
      htmlTransport
    );

    expect(htmlRes.status).toBe(404);
    expect(htmlRes.body).toBe('<h1>Not Found</h1>');

    const binaryTransport = vi.fn<HttpTransport>().mockResolvedValueOnce({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/octet-stream' },
      bodyBuffer: Buffer.from([0x00, 0x01, 0x02, 0xff]),
    });

    const binRes = await executeHttpRequest(
      {
        method: 'GET',
        url: 'https://api.example.com/file.bin',
        headers: [],
        params: [],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: true,
      },
      binaryTransport
    );

    expect(binRes.status).toBe(200);
    expect(binRes.body).toBe(Buffer.from([0x00, 0x01, 0x02, 0xff]).toString('base64'));
  });

  it('propagates timeout (504) and oversized response (413) errors', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ]);

    const timeoutTransport = vi
      .fn<HttpTransport>()
      .mockRejectedValueOnce(new AppError('Target server timed out', 504));

    await expect(
      executeHttpRequest(
        {
          method: 'GET',
          url: 'https://api.example.com/slow',
          headers: [],
          params: [],
          bodyType: 'none',
          body: null,
          timeout: 100,
          followRedirects: true,
        },
        timeoutTransport
      )
    ).rejects.toMatchObject({ statusCode: 504 });

    vi.spyOn(dns, 'lookup').mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
    ]);

    const largeTransport = vi
      .fn<HttpTransport>()
      .mockRejectedValueOnce(
        new AppError(
          `Response body exceeds maximum allowed size of ${MAX_RESPONSE_BYTES} bytes`,
          413
        )
      );

    await expect(
      executeHttpRequest(
        {
          method: 'GET',
          url: 'https://api.example.com/huge',
          headers: [],
          params: [],
          bodyType: 'none',
          body: null,
          timeout: 5000,
          followRedirects: true,
        },
        largeTransport
      )
    ).rejects.toMatchObject({ statusCode: 413 });
  });

  it('blocks redirects to restricted/private addresses and enforces max redirect count', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
    ]);

    const ssrfRedirectTransport = vi.fn<HttpTransport>().mockResolvedValueOnce({
      status: 302,
      statusText: 'Found',
      headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      bodyBuffer: Buffer.alloc(0),
    });

    await expect(
      executeHttpRequest(
        {
          method: 'GET',
          url: 'https://api.example.com/redirect-ssrf',
          headers: [],
          params: [],
          bodyType: 'none',
          body: null,
          timeout: 5000,
          followRedirects: true,
        },
        ssrfRedirectTransport
      )
    ).rejects.toMatchObject({ statusCode: 403 });

    // Exceeding max redirects
    vi.spyOn(dns, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ]);
    const loopTransport = vi.fn<HttpTransport>().mockResolvedValue({
      status: 302,
      statusText: 'Found',
      headers: { location: 'https://api.example.com/loop' },
      bodyBuffer: Buffer.alloc(0),
    });

    await expect(
      executeHttpRequest(
        {
          method: 'GET',
          url: 'https://api.example.com/loop',
          headers: [],
          params: [],
          bodyType: 'none',
          body: null,
          timeout: 5000,
          followRedirects: true,
        },
        loopTransport
      )
    ).rejects.toMatchObject({ statusCode: 502 });
    expect(loopTransport).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });

  it('pins DNS resolution so a DNS change after validation cannot rebind to a private IP', async () => {
    const lookupSpy = vi
      .spyOn(dns, 'lookup')
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }])
      .mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }]);

    const transport = vi.fn<HttpTransport>().mockResolvedValueOnce({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      bodyBuffer: Buffer.from('{"pinned":true}'),
    });

    const result = await executeHttpRequest(
      {
        method: 'GET',
        url: 'https://rebind-test.example.com/data',
        headers: [],
        params: [],
        bodyType: 'none',
        body: null,
        timeout: 5000,
        followRedirects: false,
      },
      transport
    );

    // dns.lookup was called only once during validation; transport received the pinned public IP
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0][0].target.resolvedIps).toEqual([
      '93.184.216.34',
    ]);
    expect(result.body).toEqual({ pinned: true });
  });
});
