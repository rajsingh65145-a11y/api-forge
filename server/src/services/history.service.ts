import { BodyType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { ExecutedRequestResponse } from './requestExecution.service';
import { AppError } from '../utils/appError';
import {
  categorizeExecutionError,
  sanitizeHeaderList,
  sanitizeHeadersRecord,
  sanitizeHistoryBody,
  sanitizeParamsList,
  sanitizeUrl,
} from '../utils/historySanitizer';
import type { ListHistoryQuery } from '../validators/history.validator';
import type { ExecuteRequestInput } from '../validators/request.validator';

function toPrismaBodyType(bodyType: string): BodyType {
  return bodyType === 'form-data' ? BodyType.form_data : (bodyType as BodyType);
}

function fromPrismaBodyType(bodyType: BodyType): string {
  return bodyType === BodyType.form_data ? 'form-data' : bodyType;
}

export interface RecordHistoryParams {
  userId: string;
  input: ExecuteRequestInput;
  result?: ExecutedRequestResponse;
  error?: unknown;
  elapsedMs?: number;
}

export async function recordExecutionHistory({
  userId,
  input,
  result,
  error,
  elapsedMs = 1,
}: RecordHistoryParams) {
  const sanitizedUrl = sanitizeUrl(input.url);
  const sanitizedParams = sanitizeParamsList(input.params);
  const sanitizedHeaders = sanitizeHeaderList(input.headers);
  const requestContentType = input.headers.find(
    (h) => h.enabled !== false && h.key.trim().toLowerCase() === 'content-type'
  )?.value;
  const sanitizedRequestBody = sanitizeHistoryBody(input.body, {
    bodyType: input.bodyType,
    contentType: requestContentType,
  });
  const authType = input.auth?.type ?? 'none';

  if (result) {
    const responseContentType = result.headers['content-type'];
    return prisma.requestHistory.create({
      data: {
        userId,
        method: input.method,
        url: sanitizedUrl,
        params: sanitizedParams as Prisma.InputJsonValue,
        headers: sanitizedHeaders as Prisma.InputJsonValue,
        bodyType: toPrismaBodyType(input.bodyType),
        body: sanitizedRequestBody,
        authType,
        status: result.status,
        statusText: result.statusText,
        responseHeaders: sanitizeHeadersRecord(
          result.headers
        ) as Prisma.InputJsonValue,
        responseBody: sanitizeHistoryBody(result.body, {
          contentType: responseContentType,
        }),
        timeMs: result.time,
        sizeBytes: result.size,
        success: true,
        errorCategory: null,
        error: Prisma.JsonNull,
      },
    });
  }

  const categorized = categorizeExecutionError(error);

  return prisma.requestHistory.create({
    data: {
      userId,
      method: input.method,
      url: sanitizedUrl,
      params: sanitizedParams as Prisma.InputJsonValue,
      headers: sanitizedHeaders as Prisma.InputJsonValue,
      bodyType: toPrismaBodyType(input.bodyType),
      body: sanitizedRequestBody,
      authType,
      status: null,
      statusText: null,
      responseHeaders: Prisma.JsonNull,
      responseBody: null,
      timeMs: Math.max(1, Math.round(elapsedMs)),
      sizeBytes: 0,
      success: false,
      errorCategory: categorized.category,
      error: categorized as Prisma.InputJsonValue,
    },
  });
}

function serializeHistorySummary(entry: {
  id: string;
  method: string;
  url: string;
  bodyType: BodyType;
  authType: string;
  status: number | null;
  statusText: string | null;
  timeMs: number;
  sizeBytes: number;
  success: boolean;
  errorCategory: string | null;
  error: Prisma.JsonValue | null;
  executedAt: Date;
}) {
  return {
    id: entry.id,
    method: entry.method,
    url: entry.url,
    bodyType: fromPrismaBodyType(entry.bodyType),
    authType: entry.authType,
    status: entry.status,
    statusText: entry.statusText,
    timeMs: entry.timeMs,
    sizeBytes: entry.sizeBytes,
    success: entry.success,
    errorCategory: entry.errorCategory,
    error: entry.error,
    executedAt: entry.executedAt,
  };
}

export async function listHistory(userId: string, query: ListHistoryQuery) {
  const where: Prisma.RequestHistoryWhereInput = {
    userId,
    ...(query.search
      ? { url: { contains: query.search, mode: 'insensitive' } }
      : {}),
    ...(query.method ? { method: query.method } : {}),
    ...(query.status !== undefined ? { status: query.status } : {}),
    ...(query.success !== undefined ? { success: query.success } : {}),
    ...(query.from || query.to
      ? {
          executedAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;

  const [entries, total] = await Promise.all([
    prisma.requestHistory.findMany({
      where,
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
      select: {
        id: true,
        method: true,
        url: true,
        bodyType: true,
        authType: true,
        status: true,
        statusText: true,
        timeMs: true,
        sizeBytes: true,
        success: true,
        errorCategory: true,
        error: true,
        executedAt: true,
      },
    }),
    prisma.requestHistory.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: entries.map(serializeHistorySummary),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPrevPage: query.page > 1,
    },
  };
}

export async function getHistoryById(userId: string, historyId: string) {
  const entry = await prisma.requestHistory.findFirst({
    where: { id: historyId, userId },
  });

  if (!entry) {
    throw new AppError('History entry not found', 404);
  }

  const bodyType = fromPrismaBodyType(entry.bodyType);

  return {
    id: entry.id,
    method: entry.method,
    url: entry.url,
    params: entry.params,
    headers: entry.headers,
    bodyType,
    body: entry.body,
    authType: entry.authType,
    status: entry.status,
    statusText: entry.statusText,
    responseHeaders: entry.responseHeaders,
    responseBody: entry.responseBody,
    timeMs: entry.timeMs,
    sizeBytes: entry.sizeBytes,
    success: entry.success,
    errorCategory: entry.errorCategory,
    error: entry.error,
    executedAt: entry.executedAt,
    rerunConfig: {
      method: entry.method,
      url: entry.url,
      params: entry.params,
      headers: entry.headers,
      bodyType,
      body: entry.body,
      authType: entry.authType,
      requiresAuthReentry: entry.authType !== 'none',
    },
  };
}

export async function deleteHistoryById(userId: string, historyId: string) {
  const existing = await prisma.requestHistory.findFirst({
    where: { id: historyId, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('History entry not found', 404);
  }

  await prisma.requestHistory.delete({
    where: { id: historyId },
  });
}

export async function clearUserHistory(userId: string) {
  const deleted = await prisma.$transaction(async (tx) => {
    return tx.requestHistory.deleteMany({
      where: { userId },
    });
  });

  return { deletedCount: deleted.count };
}

export async function getHistoryStats(userId: string) {
  const [aggregate, successCount, methodGroups, statusGroups] =
    await Promise.all([
      prisma.requestHistory.aggregate({
        where: { userId },
        _count: { _all: true },
        _avg: { timeMs: true },
      }),
      prisma.requestHistory.count({
        where: { userId, success: true },
      }),
      prisma.requestHistory.groupBy({
        by: ['method'],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.requestHistory.groupBy({
        by: ['status'],
        where: { userId, status: { not: null } },
        _count: { _all: true },
      }),
    ]);

  const totalRequests = aggregate._count._all;
  const failedRequests = totalRequests - successCount;

  const methodDistribution: Record<string, number> = {};
  for (const group of methodGroups) {
    methodDistribution[group.method] = group._count._all;
  }

  const statusDistribution: Record<string, number> = {};
  for (const group of statusGroups) {
    if (group.status !== null) {
      statusDistribution[String(group.status)] = group._count._all;
    }
  }

  return {
    totalRequests,
    successfulRequests: successCount,
    failedRequests,
    averageResponseTimeMs: aggregate._avg.timeMs
      ? Math.round(aggregate._avg.timeMs)
      : 0,
    methodDistribution,
    statusDistribution,
  };
}
