export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: ApiErrorDetail[];
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly errors: ApiErrorDetail[];

  constructor(message: string, status: number, errors: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.errors = errors;
  }
}

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1'
).replace(/\/+$/, '');

const CSRF_COOKIE_NAME = 'apiforge_csrf';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CSRF_EXEMPT_PATHS = new Set(['/auth/login', '/auth/register']);

// In-memory CSRF token fallback for cross-origin deployments where document.cookie
// cannot read cookies set on a separate backend domain (never stored in LocalStorage).
let inMemoryCsrfToken: string | null = null;

export function clearInMemoryCsrfToken(): void {
  inMemoryCsrfToken = null;
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined' || !document.cookie) {
    return null;
  }
  const prefix = `${CSRF_COOKIE_NAME}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

async function resolveCsrfToken(): Promise<string | null> {
  const fromCookie = readCsrfCookie();
  if (fromCookie) {
    inMemoryCsrfToken = fromCookie;
    return fromCookie;
  }

  if (inMemoryCsrfToken) {
    return inMemoryCsrfToken;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/auth/csrf`, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ApiEnvelope<{ csrfToken?: string }>;
    if (json?.success && typeof json.data?.csrfToken === 'string') {
      inMemoryCsrfToken = json.data.csrfToken;
      return inMemoryCsrfToken;
    }
  } catch {
    return null;
  }

  return null;
}

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  suppressUnauthorizedEvent?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    signal,
    suppressUnauthorizedEvent = false,
  } = options;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (
    STATE_CHANGING_METHODS.has(method) &&
    !CSRF_EXEMPT_PATHS.has(normalizedPath)
  ) {
    const csrfToken = await resolveCsrfToken();
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError('Request timed out or was cancelled.', 408);
    }
    throw new ApiClientError(
      'Unable to reach the APIForge server. Please check your connection.',
      0
    );
  }

  let parsed: ApiEnvelope<T> | null = null;
  try {
    parsed = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed?.success) {
    if (response.status === 401) {
      clearInMemoryCsrfToken();
      if (!suppressUnauthorizedEvent) {
        notifyUnauthorized();
      }
    }

    const message =
      parsed?.message ||
      `Request failed with status ${response.status || 'unknown'}`;
    throw new ApiClientError(
      message,
      response.status,
      parsed?.errors ?? []
    );
  }

  if (normalizedPath === '/auth/logout') {
    clearInMemoryCsrfToken();
  }

  return parsed.data;
}
