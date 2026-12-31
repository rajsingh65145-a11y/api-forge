import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTx = {
  request: {
    updateMany: vi.fn(),
  },
  folder: {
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
    collection: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    folder: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    request: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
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

describe('Phase 3: Collections, Folders, Saved Requests & Ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Authentication & Validation', () => {
    it('rejects unauthenticated access to collections, folders, and requests', async () => {
      expect((await request(app).get('/api/v1/collections')).status).toBe(401);
      expect((await request(app).post('/api/v1/collections').send({ name: 'Test' })).status).toBe(401);
      expect((await request(app).patch('/api/v1/folders/folder-1').send({ name: 'F' })).status).toBe(401);
      expect((await request(app).get('/api/v1/requests/req-1')).status).toBe(401);
    });

    it('rejects invalid resource IDs and invalid collection/request data', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');

      mockUser('user-1', 'u1@example.com', 'User 1');
      const emptyCol = await request(app)
        .post('/api/v1/collections')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: '   ' });
      expect(emptyCol.status).toBe(400);

      mockUser('user-1', 'u1@example.com', 'User 1');
      const badId = await request(app)
        .get('/api/v1/collections/invalid$id!')
        .set('Cookie', cookie);
      expect(badId.status).toBe(400);

      mockUser('user-1', 'u1@example.com', 'User 1');
      const badReq = await request(app)
        .post('/api/v1/collections/col-1/requests')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Bad', method: 'INVALID_METHOD', url: 'ftp://bad.com' });
      expect(badReq.status).toBe(400);
    });
  });

  describe('Collections CRUD', () => {
    it('creates, lists, renames, and deletes a collection', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();

      // Create
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.create).mockResolvedValueOnce({
        id: 'col-1',
        userId: 'user-1',
        name: 'Core API',
        description: 'Main endpoints',
        createdAt: now,
        updatedAt: now,
      } as never);

      const createRes = await request(app)
        .post('/api/v1/collections')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Core API', description: 'Main endpoints' });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.collection).toMatchObject({
        id: 'col-1',
        name: 'Core API',
        requestCount: 0,
      });

      // List
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.findMany).mockResolvedValueOnce([
        {
          id: 'col-1',
          name: 'Core API',
          description: 'Main endpoints',
          createdAt: now,
          updatedAt: now,
          _count: { requests: 2, folders: 1 },
        },
      ] as never);

      const listRes = await request(app)
        .get('/api/v1/collections')
        .set('Cookie', cookie);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.collections[0].requestCount).toBe(2);

      // List with ?include=details (single-query hydration)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.findMany).mockResolvedValueOnce([
        {
          id: 'col-1',
          name: 'Core API',
          description: 'Main endpoints',
          createdAt: now,
          updatedAt: now,
          folders: [],
          requests: [],
          _count: { requests: 0, folders: 0 },
        },
      ] as never);
      const detailListRes = await request(app)
        .get('/api/v1/collections?include=details')
        .set('Cookie', cookie);
      expect(detailListRes.status).toBe(200);
      expect(detailListRes.body.data.collections[0].folders).toEqual([]);
      expect(detailListRes.body.data.collections[0].requests).toEqual([]);

      // Rename
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.findFirst).mockResolvedValueOnce({ id: 'col-1' } as never);
      vi.mocked(prisma.collection.update).mockResolvedValueOnce({
        id: 'col-1',
        name: 'Renamed API',
        description: 'Main endpoints',
        createdAt: now,
        updatedAt: now,
        _count: { requests: 2, folders: 1 },
      } as never);

      const patchRes = await request(app)
        .patch('/api/v1/collections/col-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Renamed API' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.collection.name).toBe('Renamed API');

      // Delete
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.findFirst).mockResolvedValueOnce({ id: 'col-1' } as never);
      vi.mocked(prisma.collection.delete).mockResolvedValueOnce({ id: 'col-1' } as never);

      const delRes = await request(app)
        .delete('/api/v1/collections/col-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(delRes.status).toBe(200);
    });
  });

  describe('Folders & Circular Nesting Prevention', () => {
    it('creates, renames, safely deletes a folder, and prevents circular nesting', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();

      // Create folder
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.findFirst).mockResolvedValueOnce({ id: 'col-1' } as never);
      vi.mocked(prisma.folder.create).mockResolvedValueOnce({
        id: 'folder-1',
        userId: 'user-1',
        collectionId: 'col-1',
        parentId: null,
        name: 'Auth',
        createdAt: now,
        updatedAt: now,
      } as never);

      const createRes = await request(app)
        .post('/api/v1/collections/col-1/folders')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Auth' });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.folder.name).toBe('Auth');

      // Prevent circular nesting (folder-1 -> parentId: folder-2, where folder-2 -> parentId: folder-1)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.folder.findFirst)
        .mockResolvedValueOnce({ id: 'folder-1', collectionId: 'col-1' } as never)
        .mockResolvedValueOnce({ id: 'folder-2' } as never);
      vi.mocked(prisma.folder.findMany).mockResolvedValueOnce([
        { id: 'folder-1', parentId: null },
        { id: 'folder-2', parentId: 'folder-1' },
      ] as never);

      const circularRes = await request(app)
        .patch('/api/v1/folders/folder-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ parentId: 'folder-2' });
      expect(circularRes.status).toBe(400);
      expect(circularRes.body.message).toContain('Circular folder nesting');

      // Rename folder
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.folder.findFirst).mockResolvedValueOnce({
        id: 'folder-1',
        collectionId: 'col-1',
      } as never);
      vi.mocked(prisma.folder.update).mockResolvedValueOnce({
        id: 'folder-1',
        collectionId: 'col-1',
        parentId: null,
        name: 'Authentication',
        createdAt: now,
        updatedAt: now,
        _count: { requests: 1, children: 0 },
      } as never);

      const renameRes = await request(app)
        .patch('/api/v1/folders/folder-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Authentication' });
      expect(renameRes.status).toBe(200);
      expect(renameRes.body.data.folder.name).toBe('Authentication');

      // Delete folder safely (moves requests to root)
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.folder.findFirst).mockResolvedValueOnce({
        id: 'folder-1',
        collectionId: 'col-1',
      } as never);
      vi.mocked(prisma.folder.findMany).mockResolvedValueOnce([
        { id: 'folder-1', parentId: null },
      ] as never);
      mockTx.request.updateMany.mockResolvedValueOnce({ count: 2 });
      mockTx.folder.delete.mockResolvedValueOnce({ id: 'folder-1' });

      const delRes = await request(app)
        .delete('/api/v1/folders/folder-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(delRes.status).toBe(200);
      expect(delRes.body.data.movedRequestsToRoot).toBe(2);
    });
  });

  describe('Saved Requests & Cross-User Ownership Enforcement', () => {
    it('saves, retrieves, updates, duplicates, and deletes a request', async () => {
      const cookie = authCookieFor('user-1', 'u1@example.com');
      const now = new Date();
      const baseRecord = {
        id: 'req-1',
        userId: 'user-1',
        collectionId: 'col-1',
        folderId: null,
        name: 'Get Users',
        description: '',
        method: 'GET',
        url: 'https://api.example.com/users',
        params: [],
        headers: [],
        bodyType: 'none',
        body: '',
        auth: null,
        createdAt: now,
        updatedAt: now,
      };

      // Save
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.collection.findFirst).mockResolvedValueOnce({ id: 'col-1' } as never);
      vi.mocked(prisma.request.create).mockResolvedValueOnce(baseRecord as never);

      const createRes = await request(app)
        .post('/api/v1/collections/col-1/requests')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({
          name: 'Get Users',
          method: 'GET',
          url: 'https://api.example.com/users',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.request.name).toBe('Get Users');

      // Retrieve
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.request.findFirst).mockResolvedValueOnce(baseRecord as never);
      const getRes = await request(app)
        .get('/api/v1/requests/req-1')
        .set('Cookie', cookie);
      expect(getRes.status).toBe(200);

      // Update
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.request.findFirst).mockResolvedValueOnce({
        id: 'req-1',
        collectionId: 'col-1',
      } as never);
      vi.mocked(prisma.request.update).mockResolvedValueOnce({
        ...baseRecord,
        name: 'List Users',
      } as never);
      const patchRes = await request(app)
        .patch('/api/v1/requests/req-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'List Users' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.request.name).toBe('List Users');

      // Duplicate
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.request.findFirst).mockResolvedValueOnce(baseRecord as never);
      vi.mocked(prisma.request.create).mockResolvedValueOnce({
        ...baseRecord,
        id: 'req-2',
        name: 'Get Users (Copy)',
      } as never);
      const dupRes = await request(app)
        .post('/api/v1/requests/req-1/duplicate')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(dupRes.status).toBe(201);
      expect(dupRes.body.data.request.name).toBe('Get Users (Copy)');

      // Delete
      mockUser('user-1', 'u1@example.com', 'User 1');
      vi.mocked(prisma.request.findFirst).mockResolvedValueOnce({ id: 'req-1' } as never);
      vi.mocked(prisma.request.delete).mockResolvedValueOnce({ id: 'req-1' } as never);
      const delRes = await request(app)
        .delete('/api/v1/requests/req-1')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', 'test-csrf-token');
      expect(delRes.status).toBe(200);
    });

    it('enforces strict user ownership and blocks cross-user access with 404', async () => {
      const user2Cookie = authCookieFor('user-2', 'u2@example.com');

      // User 2 tries to access User 1's collection
      mockUser('user-2', 'u2@example.com', 'User 2');
      vi.mocked(prisma.collection.findFirst).mockResolvedValueOnce(null);
      const colRes = await request(app)
        .get('/api/v1/collections/user1-col')
        .set('Cookie', user2Cookie);
      expect(colRes.status).toBe(404);

      // User 2 tries to update User 1's folder
      mockUser('user-2', 'u2@example.com', 'User 2');
      vi.mocked(prisma.folder.findFirst).mockResolvedValueOnce(null);
      const folderRes = await request(app)
        .patch('/api/v1/folders/user1-folder')
        .set('Cookie', user2Cookie)
        .set('X-CSRF-Token', 'test-csrf-token')
        .send({ name: 'Hijacked' });
      expect(folderRes.status).toBe(404);

      // User 2 tries to read User 1's saved request
      mockUser('user-2', 'u2@example.com', 'User 2');
      vi.mocked(prisma.request.findFirst).mockResolvedValueOnce(null);
      const reqRes = await request(app)
        .get('/api/v1/requests/user1-req')
        .set('Cookie', user2Cookie);
      expect(reqRes.status).toBe(404);
    });
  });
});
