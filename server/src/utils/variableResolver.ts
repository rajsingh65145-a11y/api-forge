import type {
  ExecuteRequestInput,
  KeyValueInput,
  RequestAuthInput,
} from '../validators/request.validator';

export interface ResolvableVariable {
  key: string;
  value: string;
  enabled?: boolean;
}

const VARIABLE_PLACEHOLDER_PATTERN = /\{\{([^}]+)\}\}/g;

export function buildVariableMap(
  variables: ReadonlyArray<ResolvableVariable>
): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of variables) {
    if (item.enabled === false) continue;
    const key = item.key.trim();
    if (!key) continue;
    map.set(key, item.value);
  }
  return map;
}

export function resolveVariablesInString(
  input: string,
  variables: Map<string, string> | Record<string, string>
): string {
  if (!input || !input.includes('{{')) {
    return input;
  }

  const map =
    variables instanceof Map
      ? variables
      : new Map<string, string>(Object.entries(variables));

  return input.replace(VARIABLE_PLACEHOLDER_PATTERN, (match, rawKey: string) => {
    const key = rawKey.trim();
    if (map.has(key)) {
      return map.get(key)!;
    }
    // Preserve unresolved placeholders rather than silently replacing with empty string
    return match;
  });
}

function resolveKeyValueList(
  items: ReadonlyArray<KeyValueInput>,
  map: Map<string, string>
): KeyValueInput[] {
  return items.map((item) => ({
    ...item,
    key: resolveVariablesInString(item.key, map),
    value: resolveVariablesInString(item.value, map),
  }));
}

function resolveAuthConfig(
  auth: RequestAuthInput | undefined,
  map: Map<string, string>
): RequestAuthInput | undefined {
  if (!auth || auth.type === 'none') return auth;

  if (auth.type === 'bearer') {
    return {
      ...auth,
      token: resolveVariablesInString(auth.token, map),
    };
  }

  if (auth.type === 'basic') {
    return {
      ...auth,
      username: resolveVariablesInString(auth.username, map),
      password: resolveVariablesInString(auth.password, map),
    };
  }

  return {
    ...auth,
    key: resolveVariablesInString(auth.key, map),
    value: resolveVariablesInString(auth.value, map),
  };
}

function resolveBodyValue(
  body: ExecuteRequestInput['body'],
  map: Map<string, string>
): ExecuteRequestInput['body'] {
  if (typeof body === 'string') {
    return resolveVariablesInString(body, map);
  }
  if (Array.isArray(body)) {
    return body.map((item) => {
      if (typeof item === 'string') return resolveVariablesInString(item, map);
      if (typeof item === 'object' && item !== null) {
        const entry = item as Record<string, unknown>;
        return {
          ...entry,
          ...(typeof entry.key === 'string'
            ? { key: resolveVariablesInString(entry.key, map) }
            : {}),
          ...(typeof entry.value === 'string'
            ? { value: resolveVariablesInString(entry.value, map) }
            : {}),
        };
      }
      return item;
    });
  }
  return body;
}

export function resolveRequestVariables(
  config: ExecuteRequestInput,
  variables: Map<string, string> | ReadonlyArray<ResolvableVariable>
): ExecuteRequestInput {
  const map =
    variables instanceof Map ? variables : buildVariableMap(variables);

  return {
    ...config,
    url: resolveVariablesInString(config.url, map),
    params: resolveKeyValueList(config.params, map),
    headers: resolveKeyValueList(config.headers, map),
    body: resolveBodyValue(config.body, map),
    auth: resolveAuthConfig(config.auth, map),
  };
}
