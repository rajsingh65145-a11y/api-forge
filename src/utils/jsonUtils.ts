export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type JsonParseResult =
  | { ok: true; data: JsonValue }
  | { ok: false; error: string };

export type JsonFormatResult =
  | { ok: true; output: string }
  | { ok: false; error: string };

export function parseJsonSafely(raw: string): JsonParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'JSON input is empty.' };
  }

  try {
    const parsed = JSON.parse(trimmed) as JsonValue;
    return { ok: true, data: parsed };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    return { ok: false, error: message };
  }
}

export function formatJsonWithIndent(raw: string, indent: 2 | 4 = 2): JsonFormatResult {
  const parsed = parseJsonSafely(raw);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  return {
    ok: true,
    output: JSON.stringify(parsed.data, null, indent),
  };
}

export function minifyJson(raw: string): JsonFormatResult {
  const parsed = parseJsonSafely(raw);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  return {
    ok: true,
    output: JSON.stringify(parsed.data),
  };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadJsonFile(content: string, filename = 'response.json'): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function countJsonMatches(value: JsonValue, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;

  if (value === null) {
    return 'null'.includes(q) ? 1 : 0;
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value).toLowerCase().includes(q) ? 1 : 0;
  }
  if (typeof value === 'string') {
    return value.toLowerCase().includes(q) ? 1 : 0;
  }
  if (Array.isArray(value)) {
    return value.reduce((sum: number, item) => sum + countJsonMatches(item, q), 0);
  }

  return Object.entries(value).reduce((sum: number, [k, v]) => {
    const keyMatch = k.toLowerCase().includes(q) ? 1 : 0;
    return sum + keyMatch + countJsonMatches(v, q);
  }, 0);
}
