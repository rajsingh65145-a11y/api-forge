import { BodyType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/appError';
import type {
  CreateCollectionInput,
  UpdateCollectionInput,
} from '../validators/collection.validator';

function formatBodyType(bodyType: BodyType): string {
  return bodyType === BodyType.form_data ? 'form-data' : bodyType;
}

export async function createCollection(
  userId: string,
  input: CreateCollectionInput
) {
  const collection = await prisma.collection.create({
    data: {
      userId,
      name: input.name,
      description: input.description ?? '',
    },
  });

  return {
    id: collection.id,
    name: collection.name,
    description: collection.description,
    requestCount: 0,
    folderCount: 0,
    createdAt: collection.createdAt,
    updatedAt: collection.updatedAt,
  };
}

export async function listCollections(userId: string, includeDetails = false) {
  if (includeDetails) {
    const collections = await prisma.collection.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        folders: {
          orderBy: { createdAt: 'asc' },
        },
        requests: {
          orderBy: { updatedAt: 'desc' },
        },
        _count: {
          select: {
            requests: true,
            folders: true,
          },
        },
      },
    });

    return collections.map((col) => ({
      id: col.id,
      name: col.name,
      description: col.description,
      requestCount: col._count.requests,
      folderCount: col._count.folders,
      folders: col.folders.map((folder) => ({
        id: folder.id,
        collectionId: folder.collectionId,
        parentId: folder.parentId,
        name: folder.name,
        createdAt: folder.createdAt,
        updatedAt: folder.updatedAt,
      })),
      requests: col.requests.map((req) => ({
        id: req.id,
        collectionId: req.collectionId,
        folderId: req.folderId,
        name: req.name,
        description: req.description,
        method: req.method,
        url: req.url,
        params: req.params,
        headers: req.headers,
        bodyType: formatBodyType(req.bodyType),
        body: req.body,
        auth: req.auth,
        createdAt: req.createdAt,
        updatedAt: req.updatedAt,
      })),
      createdAt: col.createdAt,
      updatedAt: col.updatedAt,
    }));
  }

  const collections = await prisma.collection.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: {
        select: {
          requests: true,
          folders: true,
        },
      },
    },
  });

  return collections.map((col) => ({
    id: col.id,
    name: col.name,
    description: col.description,
    requestCount: col._count.requests,
    folderCount: col._count.folders,
    createdAt: col.createdAt,
    updatedAt: col.updatedAt,
  }));
}

export async function getCollectionById(userId: string, collectionId: string) {
  const collection = await prisma.collection.findFirst({
    where: { id: collectionId, userId },
    include: {
      folders: {
        orderBy: { createdAt: 'asc' },
      },
      requests: {
        orderBy: { updatedAt: 'desc' },
      },
      _count: {
        select: {
          requests: true,
          folders: true,
        },
      },
    },
  });

  if (!collection) {
    throw new AppError('Collection not found', 404);
  }

  return {
    id: collection.id,
    name: collection.name,
    description: collection.description,
    requestCount: collection._count.requests,
    folderCount: collection._count.folders,
    folders: collection.folders.map((folder) => ({
      id: folder.id,
      collectionId: folder.collectionId,
      parentId: folder.parentId,
      name: folder.name,
      createdAt: folder.createdAt,
      updatedAt: folder.updatedAt,
    })),
    requests: collection.requests.map((req) => ({
      id: req.id,
      collectionId: req.collectionId,
      folderId: req.folderId,
      name: req.name,
      description: req.description,
      method: req.method,
      url: req.url,
      params: req.params,
      headers: req.headers,
      bodyType: formatBodyType(req.bodyType),
      body: req.body,
      auth: req.auth,
      createdAt: req.createdAt,
      updatedAt: req.updatedAt,
    })),
    createdAt: collection.createdAt,
    updatedAt: collection.updatedAt,
  };
}

export async function updateCollection(
  userId: string,
  collectionId: string,
  input: UpdateCollectionInput
) {
  const existing = await prisma.collection.findFirst({
    where: { id: collectionId, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Collection not found', 404);
  }

  const updated = await prisma.collection.update({
    where: { id: collectionId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
    },
    include: {
      _count: {
        select: {
          requests: true,
          folders: true,
        },
      },
    },
  });

  return {
    id: updated.id,
    name: updated.name,
    description: updated.description,
    requestCount: updated._count.requests,
    folderCount: updated._count.folders,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export async function deleteCollection(userId: string, collectionId: string) {
  const existing = await prisma.collection.findFirst({
    where: { id: collectionId, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Collection not found', 404);
  }

  await prisma.collection.delete({
    where: { id: collectionId },
  });
}
