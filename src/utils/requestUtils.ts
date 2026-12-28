import type {
  ApiRequest,
  Environment,
  EnvironmentVariable,
  HttpMethod,
  QueryParam,
  RequestHeader,
} from '../types/api';

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

const METHODS_WITH_BODY: ReadonlySet<HttpMethod> = new Set(['POST', 'PUT', 'PATCH']);

export function methodSupportsBody(method: HttpMethod): boolean {
  return METHODS_WITH_BODY.has(method);
}

/**
 * Validates that a URL is non-empty and uses http: or https:.
 */
export function validateUrl(rawUrl: string): ValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Request URL is required.' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: `Unsupported protocol "${parsed.protocol}". Use http:// or https://.`,
      };
    }
    return { valid: true };
  } catch {
    return {
      valid: false,
      error: 'Enter a valid URL including protocol (e.g., https://api.example.com/users).',
    };
  }
}

/**
 * Appends enabled query parameters to a base URL.
 */
export function buildUrlWithParams(rawUrl: string, params: QueryParam[]): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const enabledParams = params.filter((p) => p.enabled && p.key.trim() !== '');
  const baseWithoutQuery = trimmed.split('?')[0];

  if (enabledParams.length === 0) {
    return baseWithoutQuery;
  }

  const searchParams = new URLSearchParams();
  for (const param of enabledParams) {
    searchParams.append(param.key.trim(), param.value);
  }

  return `${baseWithoutQuery}?${searchParams.toString()}`;
}

/**
 * Syncs enabled query parameters into the URL bar for display while preserving
 * {{variable}} placeholders unencoded so they remain editable and resolvable.
 */
export function buildDisplayUrlWithParams(rawUrl: string, params: QueryParam[]): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const enabledParams = params.filter((p) => p.enabled && p.key.trim() !== '');
  const baseWithoutQuery = trimmed.split('?')[0];

  if (enabledParams.length === 0) {
    return baseWithoutQuery;
  }

  const pairs = enabledParams.map((param) => {
    const key = param.key.trim();
    const val = param.value;
    const encodedKey = key.includes('{{') ? key : encodeURIComponent(key);
    const encodedVal = val.includes('{{') ? val : encodeURIComponent(val);
    return `${encodedKey}=${encodedVal}`;
  });

  return `${baseWithoutQuery}?${pairs.join('&')}`;
}

/**
 * Converts enabled header rows into a plain header record.
 */
export function buildHeadersRecord(headers: RequestHeader[]): Record<string, string> {
  const record: Record<string, string> = {};
  for (const header of headers) {
    const key = header.key.trim();
    if (header.enabled && key !== '') {
      record[key] = header.value;
    }
  }
  return record;
}

/**
 * Validates a JSON string and returns a descriptive syntax error if invalid.
 */
export function validateJsonBody(rawBody: string): ValidationResult {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    return { valid: true };
  }

  try {
    JSON.parse(trimmed);
    return { valid: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    return { valid: false, error: `Invalid JSON: ${message}` };
  }
}

/**
 * Formats a JSON string with 2-space indentation if valid.
 */
export function formatJsonString(rawBody: string): { formatted: string; isJson: boolean } {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    return { formatted: '', isJson: false };
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return {
      formatted: JSON.stringify(parsed, null, 2),
      isJson: true,
    };
  } catch {
    return { formatted: rawBody, isJson: false };
  }
}

export function buildEnvironmentMap(
  variables: EnvironmentVariable[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of variables) {
    const key = item.key.trim();
    if (item.enabled && key !== '') {
      map.set(key, item.value);
    }
  }
  return map;
}

const VARIABLE_PATTERN = /\{\{([^}]+)\}\}/g;

export function resolveTemplateString(
  input: string,
  envMap: Map<string, string>
): { value: string; missingVars: string[] } {
  const missingSet = new Set<string>();
  const resolved = input.replace(VARIABLE_PATTERN, (fullMatch, rawName: string) => {
    const varName = rawName.trim();
    if (!varName) return fullMatch;
    if (envMap.has(varName)) {
      return envMap.get(varName) ?? '';
    }
    missingSet.add(varName);
    return fullMatch;
  });

  return {
    value: resolved,
    missingVars: Array.from(missingSet),
  };
}

export type ResolveRequestResult =
  | {
      ok: true;
      url: string;
      params: QueryParam[];
      headers: RequestHeader[];
      body: string;
    }
  | {
      ok: false;
      missingVars: string[];
      error: string;
    };

/**
 * Resolves {{variable}} placeholders across URL, enabled query params,
 * enabled headers, and body without mutating the original ApiRequest.
 */
export function resolveRequestVariables(
  request: ApiRequest,
  activeEnvironment: Environment | undefined
): ResolveRequestResult {
  const envMap = buildEnvironmentMap(activeEnvironment?.variables ?? []);
  const allMissing = new Set<string>();

  const collectMissing = (missing: string[]) => {
    for (const name of missing) {
      allMissing.add(name);
    }
  };

  const urlResult = resolveTemplateString(request.url, envMap);
  collectMissing(urlResult.missingVars);

  const resolvedParams: QueryParam[] = request.params.map((param) => {
    if (!param.enabled) return { ...param };
    const keyRes = resolveTemplateString(param.key, envMap);
    const valRes = resolveTemplateString(param.value, envMap);
    collectMissing(keyRes.missingVars);
    collectMissing(valRes.missingVars);
    return {
      ...param,
      key: keyRes.value,
      value: valRes.value,
    };
  });

  const resolvedHeaders: RequestHeader[] = request.headers.map((header) => {
    if (!header.enabled) return { ...header };
    const keyRes = resolveTemplateString(header.key, envMap);
    const valRes = resolveTemplateString(header.value, envMap);
    collectMissing(keyRes.missingVars);
    collectMissing(valRes.missingVars);
    return {
      ...header,
      key: keyRes.value,
      value: valRes.value,
    };
  });

  let resolvedBody = request.body;
  if (methodSupportsBody(request.method) && request.bodyType !== 'none') {
    const bodyRes = resolveTemplateString(request.body, envMap);
    collectMissing(bodyRes.missingVars);
    resolvedBody = bodyRes.value;
  }

  if (allMissing.size > 0) {
    const missingList = Array.from(allMissing);
    const formattedVars = missingList.map((v) => `{{${v}}}`).join(', ');
    const envContext = activeEnvironment
      ? `in active environment "${activeEnvironment.name}"`
      : 'because no environment is active';
    return {
      ok: false,
      missingVars: missingList,
      error: `Undefined environment variable(s) ${formattedVars} ${envContext}.`,
    };
  }

  return {
    ok: true,
    url: urlResult.value,
    params: resolvedParams,
    headers: resolvedHeaders,
    body: resolvedBody,
  };
}
