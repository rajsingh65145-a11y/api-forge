import { prisma } from '../lib/prisma';
import { AppError } from '../utils/appError';
import {
  decryptSecret,
  encryptSecret,
  isEncryptedPayload,
} from '../utils/encryption';
import type {
  CreateEnvironmentInput,
  CreateVariableInput,
  UpdateEnvironmentInput,
  UpdateVariableInput,
} from '../validators/environment.validator';

function serializeVariable(variable: {
  id: string;
  environmentId: string;
  key: string;
  value: string;
  enabled: boolean;
  isSecret: boolean;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const plainValue =
    variable.isSecret && isEncryptedPayload(variable.value)
      ? decryptSecret(variable.value)
      : variable.value;

  return {
    id: variable.id,
    environmentId: variable.environmentId,
    key: variable.key,
    value: plainValue,
    enabled: variable.enabled,
    isSecret: variable.isSecret,
    description: variable.description,
    createdAt: variable.createdAt,
    updatedAt: variable.updatedAt,
  };
}

async function assertEnvironmentOwned(userId: string, environmentId: string) {
  const environment = await prisma.environment.findFirst({
    where: { id: environmentId, userId },
    select: { id: true, name: true },
  });

  if (!environment) {
    throw new AppError('Environment not found', 404);
  }

  return environment;
}

export async function createEnvironment(
  userId: string,
  input: CreateEnvironmentInput
) {
  const existing = await prisma.environment.findFirst({
    where: { userId, name: input.name },
    select: { id: true },
  });

  if (existing) {
    throw new AppError('An environment with this name already exists', 409, [
      { field: 'name', message: 'Environment name already exists' },
    ]);
  }

  const created = await prisma.environment.create({
    data: {
      userId,
      name: input.name,
    },
  });

  return {
    id: created.id,
    name: created.name,
    variableCount: 0,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
}

export async function listEnvironments(
  userId: string,
  includeDetails = false
) {
  if (includeDetails) {
    const [environments, settings] = await Promise.all([
      prisma.environment.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        include: {
          variables: {
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      prisma.userSettings.findUnique({
        where: { userId },
        select: { activeEnvironmentId: true },
      }),
    ]);

    const activeId = settings?.activeEnvironmentId ?? null;

    return environments.map((envItem) => ({
      id: envItem.id,
      name: envItem.name,
      variableCount: envItem.variables.length,
      isActive: envItem.id === activeId,
      variables: envItem.variables.map(serializeVariable),
      createdAt: envItem.createdAt,
      updatedAt: envItem.updatedAt,
    }));
  }

  const [environments, settings] = await Promise.all([
    prisma.environment.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: {
          select: { variables: true },
        },
      },
    }),
    prisma.userSettings.findUnique({
      where: { userId },
      select: { activeEnvironmentId: true },
    }),
  ]);

  const activeId = settings?.activeEnvironmentId ?? null;

  return environments.map((envItem) => ({
    id: envItem.id,
    name: envItem.name,
    variableCount: envItem._count.variables,
    isActive: envItem.id === activeId,
    createdAt: envItem.createdAt,
    updatedAt: envItem.updatedAt,
  }));
}

export async function getEnvironmentById(
  userId: string,
  environmentId: string
) {
  const environment = await prisma.environment.findFirst({
    where: { id: environmentId, userId },
    include: {
      variables: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!environment) {
    throw new AppError('Environment not found', 404);
  }

  return {
    id: environment.id,
    name: environment.name,
    variableCount: environment.variables.length,
    variables: environment.variables.map(serializeVariable),
    createdAt: environment.createdAt,
    updatedAt: environment.updatedAt,
  };
}

export async function updateEnvironment(
  userId: string,
  environmentId: string,
  input: UpdateEnvironmentInput
) {
  const existing = await assertEnvironmentOwned(userId, environmentId);

  if (input.name !== existing.name) {
    const duplicate = await prisma.environment.findFirst({
      where: {
        userId,
        name: input.name,
        id: { not: environmentId },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new AppError('An environment with this name already exists', 409, [
        { field: 'name', message: 'Environment name already exists' },
      ]);
    }
  }

  const updated = await prisma.environment.update({
    where: { id: environmentId },
    data: { name: input.name },
    include: {
      _count: {
        select: { variables: true },
      },
    },
  });

  return {
    id: updated.id,
    name: updated.name,
    variableCount: updated._count.variables,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };
}

export async function deleteEnvironment(
  userId: string,
  environmentId: string
) {
  await assertEnvironmentOwned(userId, environmentId);

  await prisma.$transaction(async (tx) => {
    await tx.userSettings.updateMany({
      where: { userId, activeEnvironmentId: environmentId },
      data: { activeEnvironmentId: null },
    });

    await tx.environment.delete({
      where: { id: environmentId },
    });
  });
}

export async function createVariable(
  userId: string,
  environmentId: string,
  input: CreateVariableInput
) {
  await assertEnvironmentOwned(userId, environmentId);

  const duplicate = await prisma.environmentVariable.findFirst({
    where: { environmentId, key: input.key },
    select: { id: true },
  });

  if (duplicate) {
    throw new AppError(
      `Variable "${input.key}" already exists in this environment`,
      409,
      [{ field: 'key', message: 'Duplicate variable key' }]
    );
  }

  const storedValue = input.isSecret
    ? encryptSecret(input.value)
    : input.value;

  const created = await prisma.environmentVariable.create({
    data: {
      environmentId,
      key: input.key,
      value: storedValue,
      enabled: input.enabled,
      isSecret: input.isSecret,
      description: input.description ?? null,
    },
  });

  return serializeVariable(created);
}

export async function updateVariable(
  userId: string,
  environmentId: string,
  variableId: string,
  input: UpdateVariableInput
) {
  await assertEnvironmentOwned(userId, environmentId);

  const existing = await prisma.environmentVariable.findFirst({
    where: { id: variableId, environmentId },
  });

  if (!existing) {
    throw new AppError('Environment variable not found', 404);
  }

  if (input.key !== undefined && input.key !== existing.key) {
    const duplicate = await prisma.environmentVariable.findFirst({
      where: {
        environmentId,
        key: input.key,
        id: { not: variableId },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new AppError(
        `Variable "${input.key}" already exists in this environment`,
        409,
        [{ field: 'key', message: 'Duplicate variable key' }]
      );
    }
  }

  const nextIsSecret = input.isSecret ?? existing.isSecret;
  const currentPlainValue =
    existing.isSecret && isEncryptedPayload(existing.value)
      ? decryptSecret(existing.value)
      : existing.value;
  const nextPlainValue =
    input.value !== undefined ? input.value : currentPlainValue;
  const storedValue = nextIsSecret
    ? encryptSecret(nextPlainValue)
    : nextPlainValue;

  const updated = await prisma.environmentVariable.update({
    where: { id: variableId },
    data: {
      ...(input.key !== undefined ? { key: input.key } : {}),
      value: storedValue,
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      isSecret: nextIsSecret,
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
    },
  });

  return serializeVariable(updated);
}

export async function deleteVariable(
  userId: string,
  environmentId: string,
  variableId: string
) {
  await assertEnvironmentOwned(userId, environmentId);

  const existing = await prisma.environmentVariable.findFirst({
    where: { id: variableId, environmentId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Environment variable not found', 404);
  }

  await prisma.environmentVariable.delete({
    where: { id: variableId },
  });
}

export async function getActiveEnvironment(userId: string) {
  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { activeEnvironmentId: true },
  });

  if (!settings?.activeEnvironmentId) {
    return { activeEnvironment: null };
  }

  const envRecord = await prisma.environment.findFirst({
    where: { id: settings.activeEnvironmentId, userId },
    include: {
      variables: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!envRecord) {
    await prisma.userSettings.updateMany({
      where: { userId },
      data: { activeEnvironmentId: null },
    });
    return { activeEnvironment: null };
  }

  return {
    activeEnvironment: {
      id: envRecord.id,
      name: envRecord.name,
      variableCount: envRecord.variables.length,
      variables: envRecord.variables.map(serializeVariable),
      createdAt: envRecord.createdAt,
      updatedAt: envRecord.updatedAt,
    },
  };
}

export async function setActiveEnvironment(
  userId: string,
  environmentId: string | null
) {
  if (environmentId !== null) {
    await assertEnvironmentOwned(userId, environmentId);
  }

  await prisma.userSettings.upsert({
    where: { userId },
    create: {
      userId,
      activeEnvironmentId: environmentId,
    },
    update: {
      activeEnvironmentId: environmentId,
    },
  });

  if (environmentId === null) {
    return { activeEnvironment: null };
  }

  const activeEnvironment = await getEnvironmentById(userId, environmentId);
  return { activeEnvironment };
}
