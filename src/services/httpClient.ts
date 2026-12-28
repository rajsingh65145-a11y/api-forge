import type { ApiResponse, PreparedRequestConfig, RequestError } from '../types/api';
import { formatJsonString } from '../utils/requestUtils';

export interface ExecuteRequestOptions {
  timeoutMs: number;
  followRedirects: boolean;
  prettyPrintJson: boolean;
}

export type ExecuteRequestResult =
  | { ok: true; response: ApiResponse }
  | { ok: false; error: RequestError; timeMs: number };

export async function executeHttpRequest(
  config: PreparedRequestConfig,
  options: ExecuteRequestOptions
): Promise<ExecuteRequestResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), options.timeoutMs);
  const startTime = performance.now();

  try {
    const fetchResponse = await fetch(config.url, {
      method: config.method,
      headers: config.headers,
      body: config.body,
      redirect: options.followRedirects ? 'follow' : 'manual',
      signal: controller.signal,
    });

    const rawText = await fetchResponse.text();
    const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));
    const sizeBytes = new TextEncoder().encode(rawText).length;

    const responseHeaders: Record<string, string> = {};
    fetchResponse.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });

    const contentType = fetchResponse.headers.get('content-type') ?? '';
    const looksLikeJson =
      contentType.toLowerCase().includes('application/json') ||
      contentType.toLowerCase().includes('+json') ||
      rawText.trim().startsWith('{') ||
      rawText.trim().startsWith('[');

    let displayBody = rawText;
    let isJson = false;

    if (looksLikeJson && rawText.trim().length > 0) {
      const formattedResult = formatJsonString(rawText);
      isJson = formattedResult.isJson;
      displayBody =
        formattedResult.isJson && options.prettyPrintJson
          ? formattedResult.formatted
          : rawText;
    }

    return {
      ok: true,
      response: {
        status: fetchResponse.status,
        statusText: fetchResponse.statusText || getDefaultStatusText(fetchResponse.status),
        timeMs: elapsedMs,
        sizeBytes,
        headers: responseHeaders,
        body: displayBody,
        contentType,
        isJson,
      },
    };
  } catch (err) {
    const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));

    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        timeMs: elapsedMs,
        error: {
          title: 'Request Timed Out',
          message: `The server did not respond within ${options.timeoutMs} ms.`,
          isTimeout: true,
        },
      };
    }

    const message =
      err instanceof Error
        ? err.message
        : 'An unexpected network error occurred while sending the request.';

    const isCorsLikely =
      err instanceof TypeError &&
      (message.toLowerCase().includes('failed to fetch') ||
        message.toLowerCase().includes('networkerror') ||
        message.toLowerCase().includes('load failed'));

    return {
      ok: false,
      timeMs: elapsedMs,
      error: {
        title: isCorsLikely ? 'Network or CORS Error' : 'Request Failed',
        message: isCorsLikely
          ? 'The browser blocked or could not complete this request. This is commonly caused by CORS restrictions on the target server, an unreachable host, or an offline connection.'
          : message,
        isCorsLikely,
      },
    };
  } finally {
    window.clearTimeout(timeoutId);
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
