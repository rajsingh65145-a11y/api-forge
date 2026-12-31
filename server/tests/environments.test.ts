import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTx = {
  userSettings: {
    updateMany: vi.fn(),
  },
  environment: {
    delete: vi.fn(),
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
    environment: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    environmentVariable: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    userSettings: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import {
  decryptSecret,
  encryptSecret,
  isEncryptedPayload,
} from '../src/utils/encryption';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/jwt';
import {
  resolveRequestVariables,
  resolveVariablesInString,
} from '../src/utils/variableResolver';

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

describe('Phase 5: Environments, Secret Encryption & Variable Resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('AES-256-GCM Secret Encryption', () => {
    it('encrypts and decrypts secrets in round trip and produces distinct ciphertexts', () => {
      const secret = 'sk_live_super_secret_12345';
      const enc1 = encryptSecret(secret);
      const enc2 = encryptSecret(secret);

      expect(isEncryptedPayload(enc1)).toBe(true);
      expect(enc1).not.toContain(secret);
      expect(enc1).not.toBe(enc2); // random IV per encryption
      expect(decryptSecret(enc1)).toBe(secret);
      expect(decryptSecret(enc2)).toBe(secret);
    });

    it('rejects invalid encryption keys and tampered ciphertexts without leaking secrets', () => {
      expect(() => encryptSecret('secret', 'short-bad-key')).toThrow(
        'Invalid encryption key configuration'
      );

      const encrypted = encryptSecret('top-secret-value');
      const tampered = encrypted.slice(0, -2) + 'AA';
      expect(() => decryptSecret(tampered)).toThrow(
        'Failed to decrypt secret variable'
      );
      expect(() => decryptSecret('not-encrypted')).toThrow(
        'Invalid encrypted secret format'
      );
    });
  });

  describe('Variable Resolution Utility', () => {
    it('resolves single, multiple, and repeated variables while preserving unresolved placeholders', () => {
      const vars = new Map<string, string>([
        ['baseUrl', 'https://api.example.com'],
        ['apiVersion', 'v1'],
        ['id', '42'],
      ]);

      expect(
        resolveVariablesInString('{{baseUrl}}/{{apiVersion}}/users', vars)
      ).toBe('https://api.example.com/v1/users');

      expect(
        resolveVariablesInString('{{id}}-{{id}}-{{missingVar}}', vars)
      ).toBe('42-42-{{missingVar}}');
    });

    it('resolves variables inside headers, params, body, and auth without mutating original config', () => {
      const original = {
        method: 'POST' as const,
        url: '{{baseUrl}}/items',
        params: [{ key: 'env', value: '{{envName}}', enabled: true }],
        headers: [
          { key: 'X-Api-Key', value: '{{secretKey}}', enabled: true },
          { key: 'X-Other', value: '{{unresolved}}', enabled: true },
        ],
        bodyType: 'json' as const,
        body: '{"token":"{{secretKey}}"}',
        timeout: 5000,
        followRedirects: true,
        auth: { type: 'bearer' as const, token: '{{secretKey}}' },
      };

      const resolved = resolveRequestVariables(original, [
        { key: 'baseUrl', value: 'https://api.test', enabled: true },
        { key: 'envName', value: 'staging', enabled: true },
        { key: 'secretKey', value: 'sec-999', enabled: true },
        { key: 'disabledVar', value: 'ignored', enabled: false },
      ]);

      expect(resolved.url).toBe('https://api.test/items');
      expect(resolved.params[0].value).toBe('staging');
      expect(resolved.headers[0].value).toBe('sec-999');
      expect(resolved.headers[1].value).toBe('{{unresolved}}');
      expect(resolved.body).toBe('{"token":"sec-999"}');
      expect(resolved.auth).toEqual({ type: 'bearer', token: 'sec-999' });

      // Original request object must remain untouched
      expect(original.url).toBe('{{baseUrl}}/items');
      expect(original.headers[0].value).toBe('{{secretKey}}');
      expect(original.body).toBe('{"token":"{{secretKey}}"}');
    });
  });

  describe('Environment CRUD & Ownership Isolation', () => {
    it('creates, lists, retrieves, renames, and deletes environments and prevents duplicates', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();

      // Create
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.environment.create).mockResolvedValueOnce({
        id: 'env-1',
        userId: 'user-1',
        name: 'Staging',
        createdAt: now,
        updatedAt: now,
      } as never);

      const createRes = await request(app)
        .post('/api/v1/environments')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Staging' });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.environment.name).toBe('Staging');

      // Duplicate name -> 409
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
      } as never);
      const dupRes = await request(app)
        .post('/api/v1/environments')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Staging' });
      expect(dupRes.status).toBe(409);

      // List
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findMany).mockResolvedValueOnce([
        {
          id: 'env-1',
          name: 'Staging',
          createdAt: now,
          updatedAt: now,
          _count: { variables: 1 },
        },
      ] as never);
      vi.mocked(prisma.userSettings.findUnique).mockResolvedValueOnce({
        activeEnvironmentId: 'env-1',
      } as never);

      const listRes = await request(app)
        .get('/api/v1/environments')
        .set('Cookie', cookie);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.environments[0].isActive).toBe(true);
      expect(listRes.body.data.environments[0].variableCount).toBe(1);
      expect(listRes.body.data.environments[0].variables).toBeUndefined();

      // List with ?include=details (decrypts secret variables, enforces userId scope)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findMany).mockResolvedValueOnce([
        {
          id: 'env-1',
          userId: 'user-1',
          name: 'Staging',
          createdAt: now,
          updatedAt: now,
          variables: [
            {
              id: 'var-normal',
              environmentId: 'env-1',
              key: 'BASE_URL',
              value: 'https://staging.example.com',
              enabled: true,
              isSecret: false,
              description: null,
              createdAt: now,
              updatedAt: now,
            },
            {
              id: 'var-secret',
              environmentId: 'env-1',
              key: 'API_KEY',
              value: encryptSecret('decrypted-detail-secret'),
              enabled: true,
              isSecret: true,
              description: 'Secret key',
              createdAt: now,
              updatedAt: now,
            },
          ],
        },
      ] as never);
      vi.mocked(prisma.userSettings.findUnique).mockResolvedValueOnce({
        activeEnvironmentId: 'env-1',
      } as never);

      const detailListRes = await request(app)
        .get('/api/v1/environments?include=details')
        .set('Cookie', cookie);
      expect(detailListRes.status).toBe(200);
      expect(detailListRes.body.data.environments[0]).toMatchObject({
        id: 'env-1',
        name: 'Staging',
        variableCount: 2,
        isActive: true,
      });
      expect(detailListRes.body.data.environments[0].variables).toHaveLength(2);
      expect(detailListRes.body.data.environments[0].variables[0].value).toBe(
        'https://staging.example.com'
      );
      expect(detailListRes.body.data.environments[0].variables[1].value).toBe(
        'decrypted-detail-secret'
      );
      expect(prisma.environment.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } })
      );

      // Unauthenticated ?include=details -> 401
      const unauthDetailRes = await request(app).get(
        '/api/v1/environments?include=details'
      );
      expect(unauthDetailRes.status).toBe(401);

      // Retrieve (decrypts secret variables)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        userId: 'user-1',
        name: 'Staging',
        createdAt: now,
        updatedAt: now,
        variables: [
          {
            id: 'var-1',
            environmentId: 'env-1',
            key: 'API_KEY',
            value: encryptSecret('plain-secret'),
            enabled: true,
            isSecret: true,
            description: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      } as never);

      const getRes = await request(app)
        .get('/api/v1/environments/env-1')
        .set('Cookie', cookie);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.environment.variables[0].value).toBe('plain-secret');

      // Rename
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst)
        .mockResolvedValueOnce({ id: 'env-1', name: 'Staging' } as never)
        .mockResolvedValueOnce(null);
      vi.mocked(prisma.environment.update).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Production',
        createdAt: now,
        updatedAt: now,
        _count: { variables: 1 },
      } as never);

      const patchRes = await request(app)
        .patch('/api/v1/environments/env-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Production' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.environment.name).toBe('Production');

      // Delete (clears active environment in transaction)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Production',
      } as never);
      mockTx.userSettings.updateMany.mockResolvedValueOnce({ count: 1 });
      mockTx.environment.delete.mockResolvedValueOnce({ id: 'env-1' });

      const delRes = await request(app)
        .delete('/api/v1/environments/env-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(delRes.status).toBe(200);
      expect(mockTx.userSettings.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', activeEnvironmentId: 'env-1' },
        data: { activeEnvironmentId: null },
      });
    });

    it('blocks cross-user environment access with 404', async () => {
      const user2Cookie = authCookieFor('user-2', 'u2@example.com');
      mockUser('user-2', 'u2@example.com', 'User 2');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce(null);

      const res = await request(app)
        .get('/api/v1/environments/env-of-user1')
        .set('Cookie', user2Cookie);
      expect(res.status).toBe(404);
    });
  });

  describe('Environment Variables CRUD & Secret Persistence', () => {
    it('creates secret & empty variables, updates, deletes, and rejects invalid/duplicate keys', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();

      // Invalid key -> 400
      mockUser('user-1', 'u1@example.com', 'User 1');
      const badKeyRes = await request(app)
        .post('/api/v1/environments/env-1/variables')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ key: '123-invalid', value: 'x' });
      expect(badKeyRes.status).toBe(400);

      // Create secret variable (verify encrypted value passed to Prisma)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Dev',
      } as never);
      vi.mocked(prisma.environmentVariable.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.environmentVariable.create).mockImplementationOnce(
        async (args: { data: { value: string; key: string; isSecret: boolean } }) =>
          ({
            id: 'var-1',
            environmentId: 'env-1',
            key: args.data.key,
            value: args.data.value,
            enabled: true,
            isSecret: args.data.isSecret,
            description: 'API secret',
            createdAt: now,
            updatedAt: now,
          }) as never
      );

      const createSecretRes = await request(app)
        .post('/api/v1/environments/env-1/variables')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({
          key: 'API_SECRET',
          value: 'my-secret-value',
          isSecret: true,
          description: 'API secret',
        });

      expect(createSecretRes.status).toBe(201);
      expect(createSecretRes.body.data.variable.value).toBe('my-secret-value');
      const persistedVal = vi.mocked(prisma.environmentVariable.create).mock
        .calls[0][0].data.value;
      expect(isEncryptedPayload(persistedVal)).toBe(true);
      expect(persistedVal).not.toContain('my-secret-value');

      // Create empty value variable
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Dev',
      } as never);
      vi.mocked(prisma.environmentVariable.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.environmentVariable.create).mockResolvedValueOnce({
        id: 'var-2',
        environmentId: 'env-1',
        key: 'EMPTY_VAR',
        value: '',
        enabled: true,
        isSecret: false,
        description: null,
        createdAt: now,
        updatedAt: now,
      } as never);

      const emptyRes = await request(app)
        .post('/api/v1/environments/env-1/variables')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ key: 'EMPTY_VAR', value: '' });
      expect(emptyRes.status).toBe(201);
      expect(emptyRes.body.data.variable.value).toBe('');

      // Duplicate key -> 409
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Dev',
      } as never);
      vi.mocked(prisma.environmentVariable.findFirst).mockResolvedValueOnce({
        id: 'var-1',
      } as never);

      const dupKeyRes = await request(app)
        .post('/api/v1/environments/env-1/variables')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ key: 'API_SECRET', value: 'other' });
      expect(dupKeyRes.status).toBe(409);

      // Update variable
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Dev',
      } as never);
      vi.mocked(prisma.environmentVariable.findFirst).mockResolvedValueOnce({
        id: 'var-2',
        environmentId: 'env-1',
        key: 'EMPTY_VAR',
        value: '',
        enabled: true,
        isSecret: false,
        description: null,
      } as never);
      vi.mocked(prisma.environmentVariable.update).mockResolvedValueOnce({
        id: 'var-2',
        environmentId: 'env-1',
        key: 'EMPTY_VAR',
        value: 'now-filled',
        enabled: true,
        isSecret: false,
        description: null,
        createdAt: now,
        updatedAt: now,
      } as never);

      const updRes = await request(app)
        .patch('/api/v1/environments/env-1/variables/var-2')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ value: 'now-filled' });
      expect(updRes.status).toBe(200);
      expect(updRes.body.data.variable.value).toBe('now-filled');

      // Delete variable
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        name: 'Dev',
      } as never);
      vi.mocked(prisma.environmentVariable.findFirst).mockResolvedValueOnce({
        id: 'var-2',
      } as never);
      vi.mocked(prisma.environmentVariable.delete).mockResolvedValueOnce({
        id: 'var-2',
      } as never);

      const delVarRes = await request(app)
        .delete('/api/v1/environments/env-1/variables/var-2')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(delVarRes.status).toBe(200);
    });
  });

  describe('Active Environment Management', () => {
    it('sets, retrieves, clears active environment, and blocks selecting another user environment', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();

      // Set active
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst)
        .mockResolvedValueOnce({ id: 'env-1', name: 'Dev' } as never)
        .mockResolvedValueOnce({
          id: 'env-1',
          userId: 'user-1',
          name: 'Dev',
          variables: [],
          createdAt: now,
          updatedAt: now,
        } as never);
      vi.mocked(prisma.userSettings.upsert).mockResolvedValueOnce({
        activeEnvironmentId: 'env-1',
      } as never);

      const setRes = await request(app)
        .patch('/api/v1/environments/active')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ environmentId: 'env-1' });
      expect(setRes.status).toBe(200);
      expect(setRes.body.data.activeEnvironment.id).toBe('env-1');

      // Get active
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.userSettings.findUnique).mockResolvedValueOnce({
        activeEnvironmentId: 'env-1',
      } as never);
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce({
        id: 'env-1',
        userId: 'user-1',
        name: 'Dev',
        variables: [],
        createdAt: now,
        updatedAt: now,
      } as never);

      const getActiveRes = await request(app)
        .get('/api/v1/environments/active')
        .set('Cookie', cookie);
      expect(getActiveRes.status).toBe(200);
      expect(getActiveRes.body.data.activeEnvironment.id).toBe('env-1');

      // Clear active
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.userSettings.upsert).mockResolvedValueOnce({
        activeEnvironmentId: null,
      } as never);

      const clearRes = await request(app)
        .patch('/api/v1/environments/active')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ environmentId: null });
      expect(clearRes.status).toBe(200);
      expect(clearRes.body.data.activeEnvironment).toBeNull();

      // Reject selecting another user's environment -> 404
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.environment.findFirst).mockResolvedValueOnce(null);
      const foreignRes = await request(app)
        .patch('/api/v1/environments/active')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ environmentId: 'env-of-user2' });
      expect(foreignRes.status).toBe(404);
    });
  });
});
