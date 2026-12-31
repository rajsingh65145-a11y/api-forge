import { prisma } from '../lib/prisma';
import { AppError } from '../utils/appError';
import type {
  CreateFolderInput,
  UpdateFolderInput,
} from '../validators/folder.validator';

async function assertCollectionOwned(
  userId: string,
  collectionId: string
): Promise<void> {
  const collection = await prisma.collection.findFirst({
    where: { id: collectionId, userId },
    select: { id: true },
  });
  if (!collection) {
    throw new AppError('Collection not found', 404);
  }
}

async function assertValidParentFolder(
  userId: string,
  collectionId: string,
  parentId: string
): Promise<void> {
  const parent = await prisma.folder.findFirst({
    where: { id: parentId, userId, collectionId },
    select: { id: true },
  });
  if (!parent) {
    throw new AppError('Parent folder not found in this collection', 404);
  }
}

async function checkCircularNesting(
  folderId: string,
  proposedParentId: string,
  userId: string,
  collectionId: string
): Promise<void> {
  if (folderId === proposedParentId) {
    throw new AppError('A folder cannot be nested inside itself', 400);
  }

  const allFolders = await prisma.folder.findMany({
    where: { userId, collectionId },
    select: { id: true, parentId: true },
  });

  const parentMap = new Map<string, string | null>();
  for (const f of allFolders) {
    parentMap.set(f.id, f.parentId);
  }

  const visited = new Set<string>();
  let cursor: string | null | undefined = proposedParentId;

  while (cursor) {
    if (cursor === folderId) {
      throw new AppError('Circular folder nesting is not allowed', 400);
    }
    if (visited.has(cursor)) {
      throw new AppError('Circular folder hierarchy detected', 400);
    }
    visited.add(cursor);
    cursor = parentMap.get(cursor) ?? null;
  }
}

function collectDescendantIds(
  rootId: string,
  folders: Array<{ id: string; parentId: string | null }>
): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const f of folders) {
    if (f.parentId) {
      const list = childrenByParent.get(f.parentId) ?? [];
      list.push(f.id);
      childrenByParent.set(f.parentId, list);
    }
  }

  const result: string[] = [];
  const queue: string[] = [rootId];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);

    const children = childrenByParent.get(current) ?? [];
    for (const childId of children) {
      queue.push(childId);
    }
  }

  return result;
}

export async function createFolder(
  userId: string,
  collectionId: string,
  input: CreateFolderInput
) {
  await assertCollectionOwned(userId, collectionId);

  if (input.parentId) {
    await assertValidParentFolder(userId, collectionId, input.parentId);
  }

  const folder = await prisma.folder.create({
    data: {
      userId,
      collectionId,
      parentId: input.parentId ?? null,
      name: input.name,
    },
  });

  return {
    id: folder.id,
    collectionId: folder.collectionId,
    parentId: folder.parentId,
    name: folder.name,
    requestCount: 0,
    childCount: 0,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  };
}

export async function listFolders(userId: string, collectionId: string) {
  await assertCollectionOwned(userId, collectionId);

  const folders = await prisma.folder.findMany({
    where: { userId, collectionId },
    orderBy: { createdAt: 'asc' },
    include: {
      _count: {
        select: {
          requests: true,
          children: true,
        },
      },
    },
  });

  return folders.map((f) => ({
    id: f.id,
    collectionId: f.collectionId,
    parentId: f.parentId,
    name: f.name,
    requestCount: f._count.requests,
    childCount: f._count.children,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  }));
}

export async function updateFolder(
  userId: string,
  folderId: string,
  input: UpdateFolderInput
) {
  const existing = await prisma.folder.findFirst({
    where: { id: folderId, userId },
    select: { id: true, collectionId: true },
  });

  if (!existing) {
    throw new AppError('Folder not found', 404);
  }

  if (input.parentId !== undefined && input.parentId !== null) {
    await assertValidParentFolder(userId, existing.collectionId, input.parentId);
    await checkCircularNesting(
      folderId,
      input.parentId,
      userId,
      existing.collectionId
    );
  }

  const updated = await prisma.folder.update({
    where: { id: folderId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
    },
    include: {
      _count: {
        select: {
          requests: true,
          children: true,
        },
      },
    },
  });

  return {
    id: updated.id,
    collectionId: updated.collectionId,
    parentId: updated.parentId,
    name: updated.name,
    requestCount: updated._count.requests,
    childCount: updated._count.children,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export async function deleteFolder(userId: string, folderId: string) {
  const existing = await prisma.folder.findFirst({
    where: { id: folderId, userId },
    select: { id: true, collectionId: true },
  });

  if (!existing) {
    throw new AppError('Folder not found', 404);
  }

  const collectionFolders = await prisma.folder.findMany({
    where: { userId, collectionId: existing.collectionId },
    select: { id: true, parentId: true },
  });

  const folderIdsToDelete = collectDescendantIds(folderId, collectionFolders);

  const movedRequestsCount = await prisma.$transaction(async (tx) => {
    // Move any requests in the deleted folder tree to collection root so no user requests are lost
    const moved = await tx.request.updateMany({
      where: {
        userId,
        collectionId: existing.collectionId,
        folderId: { in: folderIdsToDelete },
      },
      data: { folderId: null },
    });

    await tx.folder.delete({
      where: { id: folderId },
    });

    return moved.count;
  });

  return {
    deletedFolderId: folderId,
    movedRequestsToRoot: movedRequestsCount,
  };
}
