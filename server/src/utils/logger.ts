import { env } from '../config/env';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  timestamp: string;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  errorName?: string;
  stack?: string;
}

const SENSITIVE_QUERY_KEYS =
  /(secret|token|password|passwd|pwd|api[_-]?key|credential|auth|sig|signature)/i;

export function sanitizeLogPath(rawUrl: string): string {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return rawUrl;

  const basePath = rawUrl.slice(0, qIndex);
  const queryString = rawUrl.slice(qIndex + 1);

  try {
    const params = new URLSearchParams(queryString);
    for (const key of Array.from(params.keys())) {
      if (SENSITIVE_QUERY_KEYS.test(key)) {
        const count = params.getAll(key).length;
        params.delete(key);
        for (let i = 0; i < count; i++) {
          params.append(key, '[REDACTED]');
        }
      }
    }
    const serialized = params.toString();
    return serialized ? `${basePath}?${serialized}` : basePath;
  } catch {
    return basePath;
  }
}

function writeLog(entry: LogEntry): void {
  const payload = JSON.stringify({
    ...entry,
    environment: env.NODE_ENV,
  });

  if (entry.level === 'error') {
    process.stderr.write(`${payload}\n`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

export const logger = {
  info(message: string, meta: Omit<LogEntry, 'level' | 'timestamp' | 'message'> = {}): void {
    writeLog({
      level: 'info',
      timestamp: new Date().toISOString(),
      message,
      ...meta,
    });
  },
  warn(message: string, meta: Omit<LogEntry, 'level' | 'timestamp' | 'message'> = {}): void {
    writeLog({
      level: 'warn',
      timestamp: new Date().toISOString(),
      message,
      ...meta,
    });
  },
  error(message: string, meta: Omit<LogEntry, 'level' | 'timestamp' | 'message'> = {}): void {
    writeLog({
      level: 'error',
      timestamp: new Date().toISOString(),
      message,
      ...meta,
    });
  },
};
