import { BodyType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/appError';
import type {
  CreateSavedRequestInput,
  UpdateSavedRequestInput,
} from '../validators/savedRequest.validator';

function toPrismaBodyType(bodyType: string): BodyType {
  return bodyType === 'form-data' ? BodyType.form_data : (bodyType as BodyType);
}

function fromPrismaBodyType(bodyType: BodyType): string {
  return bodyType === BodyType.form_data ? 'form-data' : bodyType;
}

function serializeRequest(req: {
  id: string;
  collectionId: string;
  folderId: string | null;
  name: string;
  description: string;
  method: string;
  url: string;
  params: Prisma.JsonValue;
  headers: Prisma.JsonValue;
  bodyType: BodyType;
  body: string;
  auth: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: req.id,
    collectionId: req.collectionId,
    folderId: req.folderId,
    name: req.name,
    description: req.description,
    method: req.method,
    url: req.url,
    params: req.params,
    headers: req.headers,
    bodyType: fromPrismaBodyType(req.bodyType),
    body: req.body,
    auth: req.auth,
    createdAt: req.createdAt,
    updatedAt: req.updatedAt,
  };
}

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

async function assertFolderInCollection(
  userId: string,
  collectionId: string,
  folderId: string
): Promise<void> {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, userId, collectionId },
    select: { id: true },
  });
  if (!folder) {
    throw new AppError('Folder not found in this collection', 404);
  }
}

export async function createSavedRequest(
  userId: string,
  collectionId: string,
  input: CreateSavedRequestInput
) {
  await assertCollectionOwned(userId, collectionId);

  if (input.folderId) {
    await assertFolderInCollection(userId, collectionId, input.folderId);
  }

  const created = await prisma.request.create({
    data: {
      userId,
      collectionId,
      folderId: input.folderId ?? null,
      name: input.name,
      description: input.description ?? '',
      method: input.method,
      url: input.url ?? '',
      params: input.params as Prisma.InputJsonValue,
      headers: input.headers as Prisma.InputJsonValue,
      bodyType: toPrismaBodyType(input.bodyType),
      body: input.body ?? '',
      auth:
        input.auth === null || input.auth === undefined
          ? Prisma.JsonNull
          : (input.auth as Prisma.InputJsonValue),
    },
  });

  return serializeRequest(created);
}

export async function listSavedRequests(
  userId: string,
  collectionId: string,
  folderId?: string
) {
  await assertCollectionOwned(userId, collectionId);

  if (folderId) {
    await assertFolderInCollection(userId, collectionId, folderId);
  }

  const requests = await prisma.request.findMany({
    where: {
      userId,
      collectionId,
      ...(folderId !== undefined ? { folderId } : {}),
    },
    orderBy: { updatedAt: 'desc' },
  });

  return requests.map(serializeRequest);
}

export async function getSavedRequestById(userId: string, requestId: string) {
  const req = await prisma.request.findFirst({
    where: { id: requestId, userId },
  });

  if (!req) {
    throw new AppError('Saved request not found', 404);
  }

  return serializeRequest(req);
}

export async function updateSavedRequest(
  userId: string,
  requestId: string,
  input: UpdateSavedRequestInput
) {
  const existing = await prisma.request.findFirst({
    where: { id: requestId, userId },
    select: { id: true, collectionId: true },
  });

  if (!existing) {
    throw new AppError('Saved request not found', 404);
  }

  if (input.folderId !== undefined && input.folderId !== null) {
    await assertFolderInCollection(userId, existing.collectionId, input.folderId);
  }

  const updated = await prisma.request.update({
    where: { id: requestId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.method !== undefined ? { method: input.method } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.params !== undefined
        ? { params: input.params as Prisma.InputJsonValue }
        : {}),
      ...(input.headers !== undefined
        ? { headers: input.headers as Prisma.InputJsonValue }
        : {}),
      ...(input.bodyType !== undefined
        ? { bodyType: toPrismaBodyType(input.bodyType) }
        : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.auth !== undefined
        ? {
            auth:
              input.auth === null
                ? Prisma.JsonNull
                : (input.auth as Prisma.InputJsonValue),
          }
        : {}),
      ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
    },
  });

  return serializeRequest(updated);
}

export async function deleteSavedRequest(userId: string, requestId: string) {
  const existing = await prisma.request.findFirst({
    where: { id: requestId, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Saved request not found', 404);
  }

  await prisma.request.delete({
    where: { id: requestId },
  });
}

export async function duplicateSavedRequest(userId: string, requestId: string) {
  const existing = await prisma.request.findFirst({
    where: { id: requestId, userId },
  });

  if (!existing) {
    throw new AppError('Saved request not found', 404);
  }

  const suffix = ' (Copy)';
  const baseName =
    existing.name.length + suffix.length > 150
      ? existing.name.slice(0, 150 - suffix.length)
      : existing.name;

  const duplicated = await prisma.request.create({
    data: {
      userId,
      collectionId: existing.collectionId,
      folderId: existing.folderId,
      name: `${baseName}${suffix}`,
      description: existing.description,
      method: existing.method,
      url: existing.url,
      params: existing.params as Prisma.InputJsonValue,
      headers: existing.headers as Prisma.InputJsonValue,
      bodyType: existing.bodyType,
      body: existing.body,
      auth:
        existing.auth === null
          ? Prisma.JsonNull
          : (existing.auth as Prisma.InputJsonValue),
    },
  });

  return serializeRequest(duplicated);
}
