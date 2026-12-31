import type {
  ApiResponse,
  PreparedRequestConfig,
  RequestError,
  RequestHeader,
} from '../types/api';
import { formatJsonString } from '../utils/requestUtils';
import { ApiClientError, apiRequest } from './apiClient';

export interface ExecuteRequestOptions {
  timeoutMs: number;
  followRedirects: boolean;
  prettyPrintJson: boolean;
}

export type ExecuteRequestResult =
  | { ok: true; response: ApiResponse }
  | { ok: false; error: RequestError; timeMs: number };

interface BackendExecuteResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: unknown;
  time: number;
  size: number;
}

function toHeaderPairs(
  headers: RequestHeader[] | Record<string, string>
): RequestHeader[] {
  if (Array.isArray(headers)) {
    return headers;
  }
  return Object.entries(headers).map(([key, value], idx) => ({
    id: `hdr-${idx}`,
    key,
    value,
    enabled: true,
  }));
}

export async function executeHttpRequest(
  config: PreparedRequestConfig,
  options: ExecuteRequestOptions
): Promise<ExecuteRequestResult> {
  const startTime = performance.now();

  try {
    const clampedTimeout = Math.min(30000, Math.max(100, options.timeoutMs));
    const data = await apiRequest<BackendExecuteResponse>('/requests/execute', {
      method: 'POST',
      body: {
        method: config.method,
        url: config.url,
        headers: toHeaderPairs(config.headers),
        params: config.params ?? [],
        bodyType: config.bodyType ?? (config.body ? 'raw' : 'none'),
        body: config.body ?? null,
        timeout: clampedTimeout,
        followRedirects: options.followRedirects,
        ...(config.auth ? { auth: config.auth } : {}),
      },
    });

    const contentType = data.headers['content-type'] ?? '';
    let rawText = '';
    let isJson = false;

    if (data.body === null || data.body === undefined) {
      rawText = '';
    } else if (typeof data.body === 'string') {
      rawText = data.body;
    } else {
      isJson = true;
      rawText = JSON.stringify(data.body, null, options.prettyPrintJson ? 2 : 0);
    }

    let displayBody = rawText;
    if (!isJson && rawText.trim().length > 0) {
      const looksLikeJson =
        contentType.toLowerCase().includes('application/json') ||
        contentType.toLowerCase().includes('+json') ||
        rawText.trim().startsWith('{') ||
        rawText.trim().startsWith('[');

      if (looksLikeJson) {
        const formatted = formatJsonString(rawText);
        isJson = formatted.isJson;
        displayBody =
          formatted.isJson && options.prettyPrintJson
            ? formatted.formatted
            : rawText;
      }
    }

    return {
      ok: true,
      response: {
        status: data.status,
        statusText: data.statusText || getDefaultStatusText(data.status),
        timeMs: data.time,
        sizeBytes: data.size,
        headers: data.headers,
        body: displayBody,
        contentType,
        isJson,
      },
    };
  } catch (err) {
    const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));

    if (err instanceof ApiClientError) {
      const isTimeout = err.status === 504 || err.status === 408;
      return {
        ok: false,
        timeMs: elapsedMs,
        error: {
          title: isTimeout
            ? 'Request Timed Out'
            : err.status === 403
              ? 'Request Blocked by Security Policy'
              : 'Request Failed',
          message: err.message,
          isTimeout,
        },
      };
    }

    return {
      ok: false,
      timeMs: elapsedMs,
      error: {
        title: 'Request Failed',
        message:
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while sending the request.',
      },
    };
  }
}

function getDefaultStatusText(status: number): string {
  const map: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    500: 'Internal Server Error',
  };
  return map[status] ?? '';
}
