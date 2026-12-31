import type { KeyValueInput } from '../validators/request.validator';

export const REDACTED_VALUE = '[REDACTED]';
export const UNPARSABLE_BODY_FALLBACK = '[UNPARSABLE_BODY_REDACTED]';
export const BINARY_BODY_FALLBACK = '[BINARY_BODY_REDACTED]';
export const MAX_HISTORY_BODY_CHARS = 64 * 1024; // 64 KB

const SENSITIVE_HEADER_EXACT = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
  'x-xsrf-token',
]);

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|api[_-]?key|authorization|credential|private[_-]?key|auth)/i;

// Stricter pattern for body property names (avoids redacting benign fields like "author")
const SENSITIVE_BODY_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|api[_-]?key|authorization|credential|private[_-]?key)/i;

export function isSensitiveHeaderName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (SENSITIVE_HEADER_EXACT.has(lower)) return true;
  return SENSITIVE_KEY_PATTERN.test(lower);
}

export function isSensitiveParamName(name: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(name.trim());
}

export function isSensitiveBodyKey(name: string): boolean {
  return SENSITIVE_BODY_KEY_PATTERN.test(name.trim());
}

export function sanitizeHeaderList(
  headers: KeyValueInput[]
): KeyValueInput[] {
  return headers.map((item) => ({
    ...item,
    value: isSensitiveHeaderName(item.key) ? REDACTED_VALUE : item.value,
  }));
}

export function sanitizeHeadersRecord(
  headers: Record<string, string>
): Record<string, string> {
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    sanitized[key] = isSensitiveHeaderName(key) ? REDACTED_VALUE : value;
  }
  return sanitized;
}

export function sanitizeParamsList(params: KeyValueInput[]): KeyValueInput[] {
  return params.map((item) => ({
    ...item,
    value: isSensitiveParamName(item.key) ? REDACTED_VALUE : item.value,
  }));
}

export function sanitizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.username = '';
    parsed.password = '';

    for (const key of Array.from(parsed.searchParams.keys())) {
      if (isSensitiveParamName(key)) {
        const count = parsed.searchParams.getAll(key).length;
        parsed.searchParams.delete(key);
        for (let i = 0; i < count; i++) {
          parsed.searchParams.append(key, REDACTED_VALUE);
        }
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function sanitizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonValue(item));
  }

  if (typeof value === 'object' && value !== null) {
    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (isSensitiveBodyKey(key)) {
        if (
          Array.isArray(val) &&
          val.some((item) => typeof item === 'object' && item !== null)
        ) {
          sanitized[key] = sanitizeJsonValue(val);
        } else {
          sanitized[key] = REDACTED_VALUE;
        }
      } else {
        sanitized[key] = sanitizeJsonValue(val);
      }
    }
    return sanitized;
  }

  return value;
}

function sanitizeFormUrlEncoded(text: string): string {
  const params = new URLSearchParams(text);
  for (const key of Array.from(params.keys())) {
    if (isSensitiveBodyKey(key)) {
      const count = params.getAll(key).length;
      params.delete(key);
      for (let i = 0; i < count; i++) {
        params.append(key, REDACTED_VALUE);
      }
    }
  }
  return params.toString();
}

function sanitizeFormDataEntries(raw: unknown): unknown {
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      if (typeof item === 'object' && item !== null) {
        const entry = item as Record<string, unknown>;
        const key = typeof entry.key === 'string' ? entry.key : '';
        if (key && isSensitiveBodyKey(key)) {
          return { ...entry, value: REDACTED_VALUE };
        }
        return sanitizeJsonValue(entry);
      }
      return item;
    });
  }

  if (typeof raw === 'object' && raw !== null) {
    return sanitizeJsonValue(raw);
  }

  return raw;
}

function sanitizeConservativeText(text: string): string {
  let result = text;

  // Redact Bearer / Basic auth tokens
  result = result.replace(
    /\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi,
    `$1 ${REDACTED_VALUE}`
  );

  // Redact key=value or key: value for sensitive keys
  result = result.replace(
    /([A-Za-z0-9_.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|authorization|credential|private[_-]?key)[A-Za-z0-9_.-]*)\s*([=:])\s*(?:"[^"]*"|'[^']*'|[^\s,&;\r\n]+)/gi,
    `$1$2${REDACTED_VALUE}`
  );

  return result;
}

export interface SanitizeBodyOptions {
  bodyType?: string;
  contentType?: string;
}

export function sanitizeHistoryBody(
  raw: unknown,
  options: SanitizeBodyOptions = {}
): string {
  if (raw === null || raw === undefined) return '';

  const contentType = (options.contentType ?? '').toLowerCase();
  const bodyType = (options.bodyType ?? '').toLowerCase();

  // Handle binary content types safely
  if (
    contentType.startsWith('image/') ||
    contentType.startsWith('audio/') ||
    contentType.startsWith('video/') ||
    contentType.includes('application/octet-stream') ||
    contentType.includes('application/pdf') ||
    contentType.includes('application/zip')
  ) {
    return BINARY_BODY_FALLBACK;
  }

  // Handle already-parsed JSON objects/arrays
  if (typeof raw !== 'string') {
    if (bodyType === 'form-data') {
      return truncateHistoryBody(sanitizeFormDataEntries(raw));
    }
    return truncateHistoryBody(sanitizeJsonValue(raw));
  }

  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (raw.includes('\0')) {
    return BINARY_BODY_FALLBACK;
  }

  // Form-data sent as JSON string of entries
  if (bodyType === 'form-data') {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return truncateHistoryBody(sanitizeFormDataEntries(parsed));
    } catch {
      return truncateHistoryBody(sanitizeConservativeText(raw));
    }
  }

  // URL-encoded form body
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return truncateHistoryBody(sanitizeFormUrlEncoded(raw));
  }

  // JSON body (explicit or JSON-shaped)
  const isExplicitJson =
    bodyType === 'json' ||
    contentType.includes('application/json') ||
    contentType.includes('+json');
  const looksLikeJson =
    trimmed.startsWith('{') || trimmed.startsWith('[');

  if (isExplicitJson || looksLikeJson) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return truncateHistoryBody(sanitizeJsonValue(parsed));
    } catch {
      // Malformed JSON that was declared as JSON cannot be safely inspected structurally
      if (isExplicitJson) {
        return UNPARSABLE_BODY_FALLBACK;
      }
    }
  }

  // Raw / unstructured text fallback with conservative redaction
  return truncateHistoryBody(sanitizeConservativeText(raw));
}

export function truncateHistoryBody(raw: unknown): string {
  if (raw === null || raw === undefined) return '';

  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  if (text.length <= MAX_HISTORY_BODY_CHARS) {
    return text;
  }

  return `${text.slice(0, MAX_HISTORY_BODY_CHARS)}\n...[truncated for history storage]`;
}

export function categorizeExecutionError(err: unknown): {
  category: string;
  title: string;
  message: string;
} {
  if (err && typeof err === 'object' && 'statusCode' in err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    const message =
      err instanceof Error ? err.message : 'Request execution failed';

    if (statusCode === 504) {
      return { category: 'timeout', title: 'Request Timed Out', message };
    }
    if (statusCode === 413) {
      return {
        category: 'response_too_large',
        title: 'Response Too Large',
        message,
      };
    }
    if (statusCode === 403) {
      return { category: 'security_blocked', title: 'Blocked Request', message };
    }
    if (statusCode === 400) {
      return { category: 'validation_error', title: 'Invalid Request', message };
    }
    if (statusCode === 502) {
      return { category: 'network_error', title: 'Network Error', message };
    }
  }

  return {
    category: 'execution_error',
    title: 'Execution Failed',
    message: 'An error occurred while executing the request',
  };
}
