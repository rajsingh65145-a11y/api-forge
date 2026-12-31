import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import { AppError } from '../utils/appError';
import {
  isRestrictedIp,
  validateAndResolveTarget,
  type ValidatedTarget,
} from '../utils/urlSecurity';
import type {
  ExecuteRequestInput,
  KeyValueInput,
  RequestAuthInput,
} from '../validators/request.validator';

export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_REDIRECTS = 5;

const RESTRICTED_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'te',
  'trailer',
  'upgrade',
  'proxy-authorization',
  'proxy-connection',
  'expect',
]);

const SENSITIVE_REDIRECT_HEADERS = new Set([
  'authorization',
  'cookie',
  'proxy-authorization',
  'x-api-key',
]);

const HEADER_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const METHODS_WITHOUT_BODY = new Set(['GET', 'HEAD']);

export interface ExecutedRequestResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: unknown;
  time: number;
  size: number;
}

export interface TransportRequestOptions {
  target: ValidatedTarget;
  method: string;
  headers: Record<string, string>;
  body?: Buffer;
  timeoutMs: number;
}

export interface TransportRawResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer;
}

export type HttpTransport = (
  options: TransportRequestOptions
) => Promise<TransportRawResponse>;

function buildValidatedHeaders(
  headerItems: KeyValueInput[]
): Record<string, string> {
  const result: Record<string, string> = {};

  for (const item of headerItems) {
    if (item.enabled === false) continue;
    const key = item.key.trim();
    if (!key) continue;

    if (!HEADER_NAME_REGEX.test(key)) {
      throw new AppError(`Invalid header name: "${key}"`, 400);
    }

    if (/[\r\n]/.test(item.value)) {
      throw new AppError(`Invalid characters in header value for "${key}"`, 400);
    }

    const lowerKey = key.toLowerCase();
    if (RESTRICTED_HEADERS.has(lowerKey)) {
      throw new AppError(`Header "${key}" cannot be overridden`, 400);
    }

    // Preserve latest enabled header with case-insensitive deduplication
    for (const existingKey of Object.keys(result)) {
      if (existingKey.toLowerCase() === lowerKey) {
        delete result[existingKey];
      }
    }

    result[key] = item.value;
  }

  return result;
}

function hasHeaderCaseInsensitive(
  headers: Record<string, string>,
  targetName: string
): boolean {
  const lower = targetName.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

function deleteHeaderCaseInsensitive(
  headers: Record<string, string>,
  targetName: string
): void {
  const lower = targetName.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      delete headers[key];
    }
  }
}

function applyAuth(
  headers: Record<string, string>,
  url: URL,
  auth?: RequestAuthInput
): void {
  if (!auth || auth.type === 'none') return;

  if (auth.type === 'bearer') {
    if (!hasHeaderCaseInsensitive(headers, 'authorization')) {
      headers['Authorization'] = `Bearer ${auth.token}`;
    }
    return;
  }

  if (auth.type === 'basic') {
    if (!hasHeaderCaseInsensitive(headers, 'authorization')) {
      const encoded = Buffer.from(
        `${auth.username}:${auth.password}`,
        'utf8'
      ).toString('base64');
      headers['Authorization'] = `Basic ${encoded}`;
    }
    return;
  }

  if (auth.type === 'api-key') {
    const key = auth.key.trim();
    if (!HEADER_NAME_REGEX.test(key) && auth.addTo === 'header') {
      throw new AppError(`Invalid API key header name: "${key}"`, 400);
    }

    if (auth.addTo === 'query') {
      url.searchParams.append(key, auth.value);
    } else if (!hasHeaderCaseInsensitive(headers, key)) {
      if (RESTRICTED_HEADERS.has(key.toLowerCase())) {
        throw new AppError(`Header "${key}" cannot be overridden`, 400);
      }
      headers[key] = auth.value;
    }
  }
}

function applyQueryParams(url: URL, params: KeyValueInput[]): void {
  for (const param of params) {
    if (param.enabled === false) continue;
    const key = param.key.trim();
    if (!key) continue;
    url.searchParams.append(key, param.value);
  }
}

async function prepareRequestBody(
  input: ExecuteRequestInput,
  headers: Record<string, string>
): Promise<Buffer | undefined> {
  if (METHODS_WITHOUT_BODY.has(input.method)) {
    return undefined;
  }

  if (input.bodyType === 'none' || input.body === null || input.body === undefined) {
    return undefined;
  }

  if (input.bodyType === 'json') {
    let serialized: string;
    if (typeof input.body === 'string') {
      const trimmed = input.body.trim();
      if (!trimmed) return undefined;
      try {
        JSON.parse(trimmed);
      } catch {
        throw new AppError('Request body is not valid JSON', 400);
      }
      serialized = input.body;
    } else {
      serialized = JSON.stringify(input.body);
    }

    if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
      headers['Content-Type'] = 'application/json';
    }
    return Buffer.from(serialized, 'utf8');
  }

  if (input.bodyType === 'raw') {
    const rawText =
      typeof input.body === 'string' ? input.body : JSON.stringify(input.body);
    if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
      headers['Content-Type'] = 'text/plain; charset=utf-8';
    }
    return Buffer.from(rawText, 'utf8');
  }

  if (input.bodyType === 'form-data') {
    const formData = new FormData();
    let rawEntries: unknown = input.body;

    if (typeof rawEntries === 'string') {
      const trimmed = rawEntries.trim();
      if (!trimmed) return undefined;
      try {
        rawEntries = JSON.parse(trimmed);
      } catch {
        throw new AppError(
          'Form-data body must be a key-value array or JSON object',
          400
        );
      }
    }

    if (Array.isArray(rawEntries)) {
      for (const item of rawEntries) {
        if (typeof item === 'object' && item !== null) {
          const entry = item as Partial<KeyValueInput>;
          if (entry.enabled === false) continue;
          const k = typeof entry.key === 'string' ? entry.key.trim() : '';
          const v = typeof entry.value === 'string' ? entry.value : String(entry.value ?? '');
          if (k) formData.append(k, v);
        }
      }
    } else if (typeof rawEntries === 'object' && rawEntries !== null) {
      for (const [k, v] of Object.entries(rawEntries)) {
        if (k.trim()) {
          formData.append(k.trim(), typeof v === 'string' ? v : String(v ?? ''));
        }
      }
    } else {
      throw new AppError('Invalid form-data body format', 400);
    }

    // Never allow manual multipart boundary override
    deleteHeaderCaseInsensitive(headers, 'content-type');
    const tempReq = new Request('http://localhost', {
      method: 'POST',
      body: formData,
    });
    const contentType = tempReq.headers.get('content-type');
    if (contentType) {
      headers['Content-Type'] = contentType;
    }
    const arrayBuffer = await tempReq.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  return undefined;
}

function createPinnedLookup(pinnedIps: string[]): NonNullable<http.RequestOptions['lookup']> {
  return ((
    _hostname: string,
    options: unknown,
    callback?: (...args: unknown[]) => void
  ) => {
    const cb =
      typeof options === 'function'
        ? (options as (...args: unknown[]) => void)
        : callback;

    if (!cb) return;

    const opts =
      typeof options === 'object' && options !== null
        ? (options as { all?: boolean; family?: number })
        : {};

    const candidates = pinnedIps.map((ip) => ({
      address: ip,
      family: net.isIPv6(ip) ? 6 : 4,
    }));

    const filtered =
      opts.family === 4 || opts.family === 6
        ? candidates.filter((c) => c.family === opts.family)
        : candidates;

    const chosen = filtered.length > 0 ? filtered : candidates;

    if (opts.all) {
      cb(null, chosen);
    } else {
      cb(null, chosen[0].address, chosen[0].family);
    }
  }) as NonNullable<http.RequestOptions['lookup']>;
}

function normalizeResponseHeaders(
  rawHeaders: http.IncomingHttpHeaders
): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    normalized[key] = Array.isArray(value) ? value.join(', ') : value;
  }
  return normalized;
}

export function defaultHttpTransport(
  options: TransportRequestOptions
): Promise<TransportRawResponse> {
  return new Promise((resolve, reject) => {
    const { target, method, headers, body, timeoutMs } = options;
    const isHttps = target.url.protocol === 'https:';
    const transportModule = isHttps ? https : http;

    const requestHeaders: Record<string, string> = { ...headers };
    if (body !== undefined) {
      requestHeaders['Content-Length'] = String(body.length);
    }

    let settled = false;
    const finish = (err: Error | null, res?: TransportRawResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        reject(err);
      } else if (res) {
        resolve(res);
      }
    };

    const reqOptions: https.RequestOptions = {
      protocol: target.url.protocol,
      hostname: target.hostname,
      port: target.port,
      path: `${target.url.pathname}${target.url.search}`,
      method,
      headers: requestHeaders,
      lookup: createPinnedLookup(target.resolvedIps),
      ...(isHttps ? { servername: target.hostname } : {}),
    };

    const req = transportModule.request(reqOptions, (res) => {
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      res.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          req.destroy();
          finish(
            new AppError(
              `Response body exceeds maximum allowed size of ${MAX_RESPONSE_BYTES} bytes`,
              413
            )
          );
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => {
        finish(null, {
          status: res.statusCode ?? 502,
          statusText: res.statusMessage ?? '',
          headers: normalizeResponseHeaders(res.headers),
          bodyBuffer: Buffer.concat(chunks),
        });
      });

      res.on('error', () => {
        finish(new AppError('Failed while reading response from target server', 502));
      });
    });

    req.on('socket', (socket) => {
      const verifyConnectedIp = () => {
        const remoteIp = socket.remoteAddress;
        if (!remoteIp) return;

        if (isRestrictedIp(remoteIp) || !target.resolvedIps.includes(remoteIp)) {
          // Allow IPv4-mapped IPv6 representation if the underlying IPv4 was pinned
          const mappedV4 = remoteIp.startsWith('::ffff:')
            ? remoteIp.slice(7)
            : null;
          if (
            !mappedV4 ||
            isRestrictedIp(mappedV4) ||
            !target.resolvedIps.includes(mappedV4)
          ) {
            req.destroy();
            finish(
              new AppError('Connection to restricted IP address blocked', 403)
            );
          }
        }
      };

      if (socket.remoteAddress) {
        verifyConnectedIp();
      } else {
        socket.on('connect', verifyConnectedIp);
      }
    });

    const timer = setTimeout(() => {
      req.destroy();
      finish(
        new AppError(`Target server timed out after ${timeoutMs} ms`, 504)
      );
    }, timeoutMs);

    req.on('error', (err) => {
      if (settled) return;
      if (err instanceof AppError) {
        finish(err);
        return;
      }
      finish(new AppError('Failed to connect to target server', 502));
    });

    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

function parseResponseBody(
  method: string,
  headers: Record<string, string>,
  buffer: Buffer
): unknown {
  if (method === 'HEAD' || buffer.length === 0) {
    return null;
  }

  const contentType = (headers['content-type'] ?? '').toLowerCase();
  const isExplicitBinary =
    contentType.startsWith('image/') ||
    contentType.startsWith('audio/') ||
    contentType.startsWith('video/') ||
    contentType.includes('application/octet-stream') ||
    contentType.includes('application/pdf') ||
    contentType.includes('application/zip');

  if (isExplicitBinary) {
    return buffer.toString('base64');
  }

  const text = buffer.toString('utf8');
  const looksLikeJson =
    contentType.includes('application/json') ||
    contentType.includes('+json') ||
    text.trimStart().startsWith('{') ||
    text.trimStart().startsWith('[');

  if (looksLikeJson) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }

  // Fallback check for binary payloads without explicit binary Content-Type
  if (buffer.includes(0)) {
    return buffer.toString('base64');
  }

  return text;
}

export async function executeHttpRequest(
  input: ExecuteRequestInput,
  transport: HttpTransport = defaultHttpTransport
): Promise<ExecutedRequestResponse> {
  const headers = buildValidatedHeaders(input.headers);
  const initialTarget = await validateAndResolveTarget(input.url);

  applyQueryParams(initialTarget.url, input.params);
  applyAuth(headers, initialTarget.url, input.auth);

  let currentMethod: string = input.method;
  let currentBody = await prepareRequestBody(input, headers);
  let currentUrl = initialTarget.url;
  let currentTarget = initialTarget;
  let redirectCount = 0;

  const startTime = performance.now();

  while (true) {
    const elapsedSoFar = performance.now() - startTime;
    const remainingTimeoutMs = Math.max(
      1,
      Math.floor(input.timeout - elapsedSoFar)
    );

    if (elapsedSoFar >= input.timeout) {
      throw new AppError(
        `Target server timed out after ${input.timeout} ms`,
        504
      );
    }

    const rawResponse = await transport({
      target: currentTarget,
      method: currentMethod,
      headers,
      body: currentBody,
      timeoutMs: remainingTimeoutMs,
    });

    const isRedirect =
      input.followRedirects &&
      REDIRECT_STATUS_CODES.has(rawResponse.status) &&
      typeof rawResponse.headers['location'] === 'string' &&
      rawResponse.headers['location'].trim() !== '';

    if (!isRedirect) {
      const totalTimeMs = Math.max(
        1,
        Math.round(performance.now() - startTime)
      );
      return {
        status: rawResponse.status,
        statusText: rawResponse.statusText,
        headers: rawResponse.headers,
        body: parseResponseBody(
          currentMethod,
          rawResponse.headers,
          rawResponse.bodyBuffer
        ),
        time: totalTimeMs,
        size: rawResponse.bodyBuffer.length,
      };
    }

    redirectCount += 1;
    if (redirectCount > MAX_REDIRECTS) {
      throw new AppError(
        `Exceeded maximum redirect limit (${MAX_REDIRECTS})`,
        502
      );
    }

    let nextUrl: URL;
    try {
      nextUrl = new URL(rawResponse.headers['location'], currentUrl);
    } catch {
      throw new AppError('Invalid redirect location header', 502);
    }

    // Re-validate redirect target against SSRF rules before connecting
    const nextTarget = await validateAndResolveTarget(nextUrl.toString());

    // Strip sensitive credentials when redirecting across origins
    if (nextTarget.url.origin !== currentUrl.origin) {
      for (const sensitiveHeader of SENSITIVE_REDIRECT_HEADERS) {
        deleteHeaderCaseInsensitive(headers, sensitiveHeader);
      }
    }

    if (
      rawResponse.status === 303 ||
      ((rawResponse.status === 301 || rawResponse.status === 302) &&
        currentMethod === 'POST')
    ) {
      currentMethod = 'GET';
      currentBody = undefined;
      deleteHeaderCaseInsensitive(headers, 'content-type');
    }

    currentUrl = nextTarget.url;
    currentTarget = nextTarget;
  }
}
