import type {
  ApiCollection,
  BodyType,
  HttpMethod,
  KeyValuePair,
  SavedRequest,
} from '../types/api';
import { downloadJsonFile } from './jsonUtils';

export const APIFORGE_EXPORT_FORMAT = 'apiforge-collections';
export const APIFORGE_EXPORT_VERSION = '1.0';

export type DuplicateStrategy = 'skip' | 'rename';

export interface ApiForgeExportPayload {
  format: typeof APIFORGE_EXPORT_FORMAT;
  version: string;
  exportedAt: string;
  collections: ApiCollection[];
}

export type ParseImportResult =
  | {
      ok: true;
      collections: ApiCollection[];
      version?: string;
    }
  | {
      ok: false;
      error: string;
    };

const VALID_METHODS: ReadonlySet<string> = new Set<HttpMethod>([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

const VALID_BODY_TYPES: ReadonlySet<string> = new Set<BodyType>([
  'none',
  'json',
  'raw',
  'form-data',
]);

function slugifyFilename(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'collection';
}

function sanitizeCollectionForExport(collection: ApiCollection): ApiCollection {
  return {
    ...collection,
    requests: collection.requests.map((req) => {
      if (!req.auth || req.auth.type === 'none') {
        return req;
      }
      // Never export credentials/secrets by default
      return {
        ...req,
        auth: { type: 'none' },
      };
    }),
  };
}

export function exportSingleCollection(collection: ApiCollection): void {
  const payload: ApiForgeExportPayload = {
    format: APIFORGE_EXPORT_FORMAT,
    version: APIFORGE_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    collections: [sanitizeCollectionForExport(collection)],
  };

  const filename = `${slugifyFilename(collection.name)}-apiforge-collection.json`;
  downloadJsonFile(JSON.stringify(payload, null, 2), filename);
}

export function exportAllCollections(collections: ApiCollection[]): void {
  const payload: ApiForgeExportPayload = {
    format: APIFORGE_EXPORT_FORMAT,
    version: APIFORGE_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    collections: collections.map(sanitizeCollectionForExport),
  };

  downloadJsonFile(
    JSON.stringify(payload, null, 2),
    'apiforge-collections-all.json'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateKeyValueList(
  raw: unknown,
  fieldName: string,
  reqLabel: string
): { ok: true; items: KeyValuePair[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return {
      ok: false,
      error: `Request "${reqLabel}" has invalid "${fieldName}" (expected an array).`,
    };
  }

  const items: KeyValuePair[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) {
      return {
        ok: false,
        error: `Request "${reqLabel}" has an invalid entry in "${fieldName}".`,
      };
    }
    if (typeof item.key !== 'string' || typeof item.value !== 'string') {
      return {
        ok: false,
        error: `Request "${reqLabel}" ${fieldName}[${i}] must have string "key" and "value".`,
      };
    }
    items.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id
          : `kv-${Date.now()}-${i}`,
      key: item.key,
      value: item.value,
      enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
      description:
        typeof item.description === 'string' ? item.description : undefined,
    });
  }

  return { ok: true, items };
}

function validateSavedRequest(
  raw: unknown,
  collectionId: string,
  colName: string,
  index: number
): { ok: true; request: SavedRequest } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return {
      ok: false,
      error: `Collection "${colName}" contains a non-object request at index ${index}.`,
    };
  }

  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    return {
      ok: false,
      error: `Collection "${colName}" request at index ${index} is missing a valid "name".`,
    };
  }

  const reqLabel = raw.name.trim();

  if (typeof raw.method !== 'string' || !VALID_METHODS.has(raw.method)) {
    return {
      ok: false,
      error: `Request "${reqLabel}" has an unsupported HTTP method.`,
    };
  }

  if (typeof raw.url !== 'string') {
    return {
      ok: false,
      error: `Request "${reqLabel}" is missing a valid "url" string.`,
    };
  }

  const paramsRes = validateKeyValueList(raw.params ?? [], 'params', reqLabel);
  if (!paramsRes.ok) return paramsRes;

  const headersRes = validateKeyValueList(
    raw.headers ?? [],
    'headers',
    reqLabel
  );
  if (!headersRes.ok) return headersRes;

  const bodyTypeRaw = typeof raw.bodyType === 'string' ? raw.bodyType : 'none';
  if (!VALID_BODY_TYPES.has(bodyTypeRaw)) {
    return {
      ok: false,
      error: `Request "${reqLabel}" has an unsupported bodyType "${bodyTypeRaw}".`,
    };
  }

  const body = typeof raw.body === 'string' ? raw.body : '';
  const now = new Date().toISOString();

  return {
    ok: true,
    request: {
      id:
        typeof raw.id === 'string' && raw.id.trim()
          ? raw.id
          : `req-${Date.now()}-${index}`,
      collectionId,
      name: reqLabel,
      method: raw.method as HttpMethod,
      url: raw.url,
      params: paramsRes.items,
      headers: headersRes.items,
      bodyType: bodyTypeRaw as BodyType,
      body,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    },
  };
}

function validateCollectionObject(
  raw: unknown,
  index: number
): { ok: true; collection: ApiCollection } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return {
      ok: false,
      error: `Collection at index ${index} is not a valid object.`,
    };
  }

  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    return {
      ok: false,
      error: `Collection at index ${index} is missing a valid "name".`,
    };
  }

  const colName = raw.name.trim();
  if (!Array.isArray(raw.requests)) {
    return {
      ok: false,
      error: `Collection "${colName}" is missing a valid "requests" array.`,
    };
  }

  const colId =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id
      : `col-${Date.now()}-${index}`;

  const validatedRequests: SavedRequest[] = [];
  for (let i = 0; i < raw.requests.length; i += 1) {
    const reqRes = validateSavedRequest(raw.requests[i], colId, colName, i);
    if (!reqRes.ok) return reqRes;
    validatedRequests.push(reqRes.request);
  }

  const now = new Date().toISOString();
  return {
    ok: true,
    collection: {
      id: colId,
      name: colName,
      description: typeof raw.description === 'string' ? raw.description : '',
      requests: validatedRequests,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    },
  };
}

export function parseAndValidateImportJson(rawText: string): ParseImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'The selected file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    return { ok: false, error: `Invalid JSON file: ${msg}` };
  }

  let rawCollections: unknown[] = [];
  let version: string | undefined;

  if (isRecord(parsed) && Array.isArray(parsed.collections)) {
    if (
      parsed.format !== undefined &&
      parsed.format !== APIFORGE_EXPORT_FORMAT
    ) {
      return {
        ok: false,
        error: `Unsupported export format "${String(parsed.format)}". Expected "${APIFORGE_EXPORT_FORMAT}".`,
      };
    }
    rawCollections = parsed.collections;
    version = typeof parsed.version === 'string' ? parsed.version : undefined;
  } else if (Array.isArray(parsed)) {
    rawCollections = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.requests)) {
    rawCollections = [parsed];
  } else {
    return {
      ok: false,
      error:
        'Unrecognized file structure. Expected an APIForge export file containing a "collections" array.',
    };
  }

  if (rawCollections.length === 0) {
    return {
      ok: false,
      error: 'The selected file does not contain any collections to import.',
    };
  }

  const collections: ApiCollection[] = [];
  for (let i = 0; i < rawCollections.length; i += 1) {
    const colRes = validateCollectionObject(rawCollections[i], i);
    if (!colRes.ok) return colRes;
    collections.push(colRes.collection);
  }

  return { ok: true, collections, version };
}

function generateUniqueId(prefix: string, usedIds: Set<string>): string {
  let candidate = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  while (usedIds.has(candidate)) {
    candidate = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }
  usedIds.add(candidate);
  return candidate;
}

function generateUniqueCollectionName(
  baseName: string,
  usedNamesLower: Set<string>
): string {
  let candidate = `${baseName} (Imported)`;
  let counter = 2;
  while (usedNamesLower.has(candidate.toLowerCase())) {
    candidate = `${baseName} (Imported ${counter})`;
    counter += 1;
  }
  return candidate;
}

export function prepareCollectionsForImport(
  incoming: ApiCollection[],
  existing: ApiCollection[],
  strategy: DuplicateStrategy
): { toAdd: ApiCollection[]; skippedCount: number } {
  const usedIds = new Set<string>(existing.map((c) => c.id));
  const usedReqIds = new Set<string>(
    existing.flatMap((c) => c.requests.map((r) => r.id))
  );
  const usedNamesLower = new Set<string>(
    existing.map((c) => c.name.trim().toLowerCase())
  );

  const toAdd: ApiCollection[] = [];
  let skippedCount = 0;
  const now = new Date().toISOString();

  for (const col of incoming) {
    const trimmedName = col.name.trim();
    const isDuplicateName = usedNamesLower.has(trimmedName.toLowerCase());

    if (isDuplicateName && strategy === 'skip') {
      skippedCount += 1;
      continue;
    }

    const finalName = isDuplicateName
      ? generateUniqueCollectionName(trimmedName, usedNamesLower)
      : trimmedName;
    usedNamesLower.add(finalName.toLowerCase());

    const finalColId = usedIds.has(col.id)
      ? generateUniqueId('col', usedIds)
      : col.id;
    usedIds.add(finalColId);

    const clonedRequests: SavedRequest[] = col.requests.map((req) => {
      const finalReqId = usedReqIds.has(req.id)
        ? generateUniqueId('req', usedReqIds)
        : req.id;
      usedReqIds.add(finalReqId);

      return {
        ...req,
        id: finalReqId,
        collectionId: finalColId,
        params: req.params.map((p) => ({ ...p })),
        headers: req.headers.map((h) => ({ ...h })),
        updatedAt: req.updatedAt || now,
      };
    });

    toAdd.push({
      ...col,
      id: finalColId,
      name: finalName,
      requests: clonedRequests,
      updatedAt: now,
    });
  }

  return { toAdd, skippedCount };
}
