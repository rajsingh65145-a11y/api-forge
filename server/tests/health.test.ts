import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();

describe('Health & Readiness endpoints', () => {
  it('GET /api/v1/health returns 200 liveness without requiring database', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.environment).toBe('test');
    expect(res.headers['x-request-id']).toBeDefined();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('GET /api/v1/health/ready returns 200 when database is connected', async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([1]);

    const res = await request(app).get('/api/v1/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.database).toBe('connected');
  });

  it('GET /api/v1/health/ready returns 503 without leaking internal DB details when DB is down', async () => {
    vi.mocked(prisma.$queryRaw).mockRejectedValueOnce(
      new Error('postgresql://postgres:secret@localhost:5432/apiforge connection refused')
    );

    const res = await request(app).get('/api/v1/health/ready');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Service unavailable');
    expect(JSON.stringify(res.body)).not.toContain('postgres');
    expect(JSON.stringify(res.body)).not.toContain('5432');
  });

  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Route not found');
  });
});
