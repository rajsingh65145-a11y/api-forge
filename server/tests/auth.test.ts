import bcrypt from 'bcrypt';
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
  },
}));

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { AUTH_COOKIE_NAME } from '../src/utils/jwt';

const app = createApp();

describe('Auth endpoints (/api/v1/auth)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/v1/auth/register', () => {
    it('registers a new user, hashes password, sets HTTP-only cookie, and omits passwordHash', async () => {
      const now = new Date();
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);
      vi.mocked(prisma.user.create).mockResolvedValueOnce({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        createdAt: now,
        updatedAt: now,
      } as never);

      const res = await request(app).post('/api/v1/auth/register').send({
        name: 'Alice',
        email: 'Alice@Example.com',
        password: 'Password123',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user).toMatchObject({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
      });
      expect(res.body.data.user.passwordHash).toBeUndefined();

      const setCookie = res.headers['set-cookie'];
      expect(setCookie).toBeDefined();
      expect(String(setCookie)).toContain(`${AUTH_COOKIE_NAME}=`);
      expect(String(setCookie)).toContain('HttpOnly');

      const createCall = vi.mocked(prisma.user.create).mock.calls[0][0];
      expect(createCall.data.email).toBe('alice@example.com');
      expect(createCall.data.passwordHash).not.toBe('Password123');
      const isHashed = await bcrypt.compare(
        'Password123',
        createCall.data.passwordHash
      );
      expect(isHashed).toBe(true);
    });

    it('returns 400 when validation fails', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: 'short',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it('returns 409 when email already exists', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: 'existing-user',
      } as never);

      const res = await request(app).post('/api/v1/auth/register').send({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123',
      });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('logs in valid user and sets HTTP-only cookie', async () => {
      const now = new Date();
      const passwordHash = await bcrypt.hash('Password123', 10);

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        passwordHash,
        createdAt: now,
        updatedAt: now,
      } as never);

      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'alice@example.com',
        password: 'Password123',
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('alice@example.com');
      expect(res.body.data.user.passwordHash).toBeUndefined();
      expect(String(res.headers['set-cookie'])).toContain(`${AUTH_COOKIE_NAME}=`);
    });

    it('returns 401 for invalid password', async () => {
      const now = new Date();
      const passwordHash = await bcrypt.hash('Password123', 10);

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        passwordHash,
        createdAt: now,
        updatedAt: now,
      } as never);

      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'alice@example.com',
        password: 'WrongPassword1',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Invalid email or password');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('returns 401 when cookie is missing', async () => {
      const res = await request(app).get('/api/v1/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('returns current user when authenticated with valid cookie', async () => {
      const now = new Date();
      const passwordHash = await bcrypt.hash('Password123', 10);

      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        passwordHash,
        createdAt: now,
        updatedAt: now,
      } as never);

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'alice@example.com',
        password: 'Password123',
      });

      const cookies = loginRes.headers['set-cookie'];

      vi.mocked(prisma.user.findUnique)
        .mockResolvedValueOnce({
          id: 'user-1',
          email: 'alice@example.com',
          name: 'Alice',
        } as never)
        .mockResolvedValueOnce({
          id: 'user-1',
          email: 'alice@example.com',
          name: 'Alice',
          createdAt: now,
          updatedAt: now,
        } as never);

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', cookies);

      expect(meRes.status).toBe(200);
      expect(meRes.body.success).toBe(true);
      expect(meRes.body.data.user).toMatchObject({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
      });
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('clears the auth cookie', async () => {
      const res = await request(app).post('/api/v1/auth/logout');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const setCookie = String(res.headers['set-cookie']);
      expect(setCookie).toContain(`${AUTH_COOKIE_NAME}=;`);
    });
  });
});
