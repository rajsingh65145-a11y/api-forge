import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { ApiClientError, apiRequest } from '../services/apiClient';
import type {
  ApiCollection,
  ApiFolder,
  ApiRequest,
  ApiResponse,
  AppSettings,
  Environment,
  EnvironmentVariable,
  HistoryEntry,
  RequestError,
  SavedRequest,
} from '../types/api';
import {
  prepareCollectionsForImport,
  type DuplicateStrategy,
} from '../utils/collectionTransfer';
import {
  runLocalStorageMigration,
  type MigrationResult,
} from '../utils/localStorageMigration';
import { useAuth } from './AuthContext';

const DEFAULT_REQUEST: ApiRequest = {
  id: 'req-default',
  name: 'Get Users',
  method: 'GET',
  url: 'https://jsonplaceholder.typicode.com/users?_limit=5',
  params: [
    {
      id: 'param-1',
      key: '_limit',
      value: '5',
      enabled: true,
      description: 'Limit results',
    },
  ],
  headers: [
    { id: 'hdr-1', key: 'Accept', value: 'application/json', enabled: true },
    {
      id: 'hdr-2',
      key: 'Content-Type',
      value: 'application/json',
      enabled: true,
    },
  ],
  bodyType: 'none',
  body: '{\n  "name": "APIForge",\n  "version": "0.1.0"\n}',
};

const DEFAULT_SETTINGS: AppSettings = {
  requestTimeoutMs: 10000,
  followRedirects: true,
  prettyPrintJson: true,
  editorFontSize: 'md',
};

function isValidApiRequest(value: unknown): value is ApiRequest {
  if (typeof value !== 'object' || value === null) return false;
  const req = value as ApiRequest;
  return (
    typeof req.id === 'string' &&
    typeof req.name === 'string' &&
    typeof req.method === 'string' &&
    typeof req.url === 'string' &&
    Array.isArray(req.params) &&
    Array.isArray(req.headers)
  );
}

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

interface BackendHistorySummary {
  id: string;
  method: HistoryEntry['method'];
  url: string;
  bodyType: HistoryEntry['bodyType'];
  authType: string;
  status: number | null;
  statusText: string | null;
  timeMs: number;
  sizeBytes: number;
  success: boolean;
  errorCategory: string | null;
  error: { title?: string; message?: string; category?: string } | null;
  executedAt: string;
}

interface BackendHistoryDetail extends BackendHistorySummary {
  params: HistoryEntry['params'];
  headers: HistoryEntry['headers'];
  body: string;
  responseHeaders: Record<string, string> | null;
  responseBody: string | null;
  rerunConfig: {
    method: HistoryEntry['method'];
    url: string;
    params: HistoryEntry['params'];
    headers: HistoryEntry['headers'];
    bodyType: HistoryEntry['bodyType'];
    body: string;
    authType: string;
    requiresAuthReentry: boolean;
  };
}

interface AppContextValue {
  isBackendSyncing: boolean;
  migrationStatus: MigrationResult | null;
  activeRequest: ApiRequest;
  setActiveRequest: (
    request: ApiRequest | ((prev: ApiRequest) => ApiRequest)
  ) => void;
  resetActiveRequest: () => void;
  activeResponse: ApiResponse | null;
  setActiveResponse: (response: ApiResponse | null) => void;
  isSending: boolean;
  setIsSending: (sending: boolean) => void;
  requestError: RequestError | null;
  setRequestError: (error: RequestError | null) => void;
  collections: ApiCollection[];
  setCollections: (
    collections:
      | ApiCollection[]
      | ((prev: ApiCollection[]) => ApiCollection[])
  ) => void;
  refreshCollections: () => Promise<void>;
  createCollection: (
    name: string,
    description?: string
  ) => Promise<ActionResult<ApiCollection>>;
  renameCollection: (
    collectionId: string,
    newName: string
  ) => Promise<ActionResult>;
  deleteCollection: (collectionId: string) => Promise<void>;
  createFolder: (
    collectionId: string,
    name: string,
    parentId?: string | null
  ) => Promise<ActionResult<ApiFolder>>;
  renameFolder: (folderId: string, newName: string) => Promise<ActionResult>;
  deleteFolder: (folderId: string) => Promise<void>;
  saveRequestToCollection: (
    collectionId: string,
    requestName: string,
    request: ApiRequest,
    folderId?: string | null
  ) => Promise<ActionResult<SavedRequest>>;
  renameSavedRequest: (
    collectionId: string,
    requestId: string,
    newName: string
  ) => Promise<ActionResult>;
  duplicateSavedRequest: (
    requestId: string
  ) => Promise<ActionResult<SavedRequest>>;
  deleteSavedRequest: (
    collectionId: string,
    requestId: string
  ) => Promise<void>;
  loadSavedRequest: (savedRequest: SavedRequest) => void;
  importCollections: (
    incoming: ApiCollection[],
    strategy: DuplicateStrategy
  ) => Promise<{ importedCount: number; skippedCount: number }>;
  history: HistoryEntry[];
  setHistory: (
    history: HistoryEntry[] | ((prev: HistoryEntry[]) => HistoryEntry[])
  ) => void;
  refreshHistory: () => Promise<void>;
  addHistoryEntry: (entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => void;
  deleteHistoryEntry: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  restoreHistoryEntry: (
    entry: HistoryEntry
  ) => Promise<{ requiresAuthReentry: boolean }>;
  environments: Environment[];
  setEnvironments: (
    envs: Environment[] | ((prev: Environment[]) => Environment[])
  ) => void;
  refreshEnvironments: () => Promise<void>;
  activeEnvironmentId: string;
  setActiveEnvironmentId: (id: string) => Promise<void>;
  createEnvironment: (name: string) => Promise<ActionResult<Environment>>;
  renameEnvironment: (id: string, newName: string) => Promise<ActionResult>;
  deleteEnvironment: (id: string) => Promise<void>;
  updateEnvironmentVariables: (
    id: string,
    variables: EnvironmentVariable[]
  ) => Promise<void>;
  settings: AppSettings;
  setSettings: (
    settings: AppSettings | ((prev: AppSettings) => AppSettings)
  ) => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (
    open: boolean | ((prev: boolean) => boolean)
  ) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return err.errors[0]?.message || err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

function mapHistorySummary(item: BackendHistorySummary): HistoryEntry {
  return {
    id: item.id,
    method: item.method,
    url: item.url,
    params: [],
    headers: [],
    bodyType: item.bodyType,
    body: '',
    timestamp: item.executedAt,
    status: item.status,
    statusText: item.statusText ?? undefined,
    timeMs: item.timeMs,
    sizeBytes: item.sizeBytes,
    success: item.success,
    errorCategory: item.errorCategory,
    authType: item.authType,
    requiresAuthReentry: item.authType !== 'none',
    error: item.error
      ? {
          title: item.error.title ?? 'Request Failed',
          message: item.error.message ?? 'Request execution failed',
          isTimeout: item.errorCategory === 'timeout',
        }
      : undefined,
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  const [activeRequest, setActiveRequest] = useLocalStorage<ApiRequest>(
    'apiforge.activeRequest',
    DEFAULT_REQUEST,
    isValidApiRequest
  );
  const [activeResponse, setActiveResponse] = useState<ApiResponse | null>(
    null
  );
  const [isSending, setIsSending] = useState<boolean>(false);
  const [requestError, setRequestError] = useState<RequestError | null>(null);

  const [collections, setCollections] = useState<ApiCollection[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [activeEnvironmentId, setActiveEnvironmentIdState] =
    useState<string>('');
  const [isBackendSyncing, setIsBackendSyncing] = useState<boolean>(false);
  const [migrationStatus, setMigrationStatus] =
    useState<MigrationResult | null>(null);

  const [settings, setSettings] = useLocalStorage<AppSettings>(
    'apiforge.settings',
    DEFAULT_SETTINGS
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] =
    useState<boolean>(false);

  const envSyncTimersRef = useRef<Map<string, number>>(new Map());
  const latestEnvVarsRef = useRef<Map<string, EnvironmentVariable[]>>(new Map());

  useEffect(() => {
    const timers = envSyncTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const refreshCollections = useCallback(async () => {
    const listData = await apiRequest<{
      collections: Array<{ id: string }>;
    }>('/collections');

    const detailed = await Promise.all(
      listData.collections.map((c) =>
        apiRequest<{ collection: ApiCollection }>(`/collections/${c.id}`).then(
          (res) => res.collection
        )
      )
    );
    setCollections(detailed);
  }, []);

  const refreshEnvironments = useCallback(async () => {
    const [listData, activeData] = await Promise.all([
      apiRequest<{ environments: Array<{ id: string }> }>('/environments'),
      apiRequest<{ activeEnvironment: Environment | null }>(
        '/environments/active'
      ),
    ]);

    const detailed = await Promise.all(
      listData.environments.map((e) =>
        apiRequest<{ environment: Environment }>(`/environments/${e.id}`).then(
          (res) => res.environment
        )
      )
    );
    setEnvironments(detailed);
    setActiveEnvironmentIdState(activeData.activeEnvironment?.id ?? '');
  }, []);

  const refreshHistory = useCallback(async () => {
    const data = await apiRequest<{ items: BackendHistorySummary[] }>(
      '/history?page=1&limit=100'
    );
    setHistory(data.items.map(mapHistorySummary));
  }, []);

  useEffect(() => {
    if (!user) {
      setCollections([]);
      setHistory([]);
      setEnvironments([]);
      setActiveEnvironmentIdState('');
      return;
    }

    let cancelled = false;

    const bootstrap = async () => {
      setIsBackendSyncing(true);
      try {
        const migResult = await runLocalStorageMigration(user.id);
        if (!cancelled) {
          setMigrationStatus(migResult);
        }
        await Promise.all([
          refreshCollections(),
          refreshEnvironments(),
          refreshHistory(),
        ]);
      } catch {
        // Individual views handle empty/error states gracefully
      } finally {
        if (!cancelled) {
          setIsBackendSyncing(false);
        }
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [user, refreshCollections, refreshEnvironments, refreshHistory]);

  const resetActiveRequest = useCallback(() => {
    setActiveRequest({
      id: `req-${Date.now()}`,
      name: 'Untitled Request',
      method: 'GET',
      url: '',
      params: [],
      headers: [
        {
          id: `hdr-${Date.now()}-1`,
          key: 'Accept',
          value: 'application/json',
          enabled: true,
        },
      ],
      bodyType: 'none',
      body: '',
    });
    setActiveResponse(null);
    setRequestError(null);
  }, [setActiveRequest]);

  const createCollection = useCallback(
    async (
      name: string,
      description = ''
    ): Promise<ActionResult<ApiCollection>> => {
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Collection name cannot be empty.' };
      }

      try {
        const res = await apiRequest<{ collection: ApiCollection }>(
          '/collections',
          {
            method: 'POST',
            body: { name: trimmed, description: description.trim() },
          }
        );
        const created: ApiCollection = {
          ...res.collection,
          folders: [],
          requests: [],
        };
        setCollections((prev) => [created, ...prev]);
        return { ok: true, data: created };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to create collection.'),
        };
      }
    },
    []
  );

  const renameCollection = useCallback(
    async (collectionId: string, newName: string): Promise<ActionResult> => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Collection name cannot be empty.' };
      }

      try {
        const res = await apiRequest<{ collection: ApiCollection }>(
          `/collections/${collectionId}`,
          {
            method: 'PATCH',
            body: { name: trimmed },
          }
        );
        setCollections((prev) =>
          prev.map((col) =>
            col.id === collectionId
              ? {
                  ...col,
                  name: res.collection.name,
                  updatedAt: res.collection.updatedAt,
                }
              : col
          )
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to rename collection.'),
        };
      }
    },
    []
  );

  const deleteCollection = useCallback(
    async (collectionId: string) => {
      await apiRequest<null>(`/collections/${collectionId}`, {
        method: 'DELETE',
      });
      setCollections((prev) => prev.filter((col) => col.id !== collectionId));
      setActiveRequest((prev) =>
        prev.collectionId === collectionId
          ? { ...prev, collectionId: undefined }
          : prev
      );
    },
    [setActiveRequest]
  );

  const createFolder = useCallback(
    async (
      collectionId: string,
      name: string,
      parentId: string | null = null
    ): Promise<ActionResult<ApiFolder>> => {
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Folder name cannot be empty.' };
      }
      try {
        const res = await apiRequest<{ folder: ApiFolder }>(
          `/collections/${collectionId}/folders`,
          {
            method: 'POST',
            body: { name: trimmed, parentId },
          }
        );
        await refreshCollections();
        return { ok: true, data: res.folder };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to create folder.'),
        };
      }
    },
    [refreshCollections]
  );

  const renameFolder = useCallback(
    async (folderId: string, newName: string): Promise<ActionResult> => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Folder name cannot be empty.' };
      }
      try {
        await apiRequest(`/folders/${folderId}`, {
          method: 'PATCH',
          body: { name: trimmed },
        });
        await refreshCollections();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to rename folder.'),
        };
      }
    },
    [refreshCollections]
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      await apiRequest(`/folders/${folderId}`, { method: 'DELETE' });
      await refreshCollections();
    },
    [refreshCollections]
  );

  const saveRequestToCollection = useCallback(
    async (
      collectionId: string,
      requestName: string,
      request: ApiRequest,
      folderId: string | null = null
    ): Promise<ActionResult<SavedRequest>> => {
      const trimmedName = requestName.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Request name cannot be empty.' };
      }

      if (!collections.some((col) => col.id === collectionId)) {
        return { ok: false, error: 'Please select a valid collection.' };
      }

      try {
        const res = await apiRequest<{ request: SavedRequest }>(
          `/collections/${collectionId}/requests`,
          {
            method: 'POST',
            body: {
              name: trimmedName,
              method: request.method,
              url: request.url,
              params: request.params,
              headers: request.headers,
              bodyType: request.bodyType,
              body: request.body,
              folderId,
              ...(request.auth ? { auth: request.auth } : {}),
            },
          }
        );

        const saved = res.request;
        setCollections((prev) =>
          prev.map((col) =>
            col.id === collectionId
              ? {
                  ...col,
                  requests: [saved, ...col.requests],
                  updatedAt: saved.updatedAt,
                }
              : col
          )
        );

        setActiveRequest((prev) => ({
          ...prev,
          id: saved.id,
          name: saved.name,
          collectionId,
          folderId: saved.folderId ?? null,
        }));

        return { ok: true, data: saved };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to save request.'),
        };
      }
    },
    [collections, setActiveRequest]
  );

  const renameSavedRequest = useCallback(
    async (
      collectionId: string,
      requestId: string,
      newName: string
    ): Promise<ActionResult> => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Request name cannot be empty.' };
      }

      try {
        const res = await apiRequest<{ request: SavedRequest }>(
          `/requests/${requestId}`,
          {
            method: 'PATCH',
            body: { name: trimmed },
          }
        );

        setCollections((prev) =>
          prev.map((col) =>
            col.id === collectionId
              ? {
                  ...col,
                  updatedAt: res.request.updatedAt,
                  requests: col.requests.map((req) =>
                    req.id === requestId ? res.request : req
                  ),
                }
              : col
          )
        );

        setActiveRequest((prev) =>
          prev.id === requestId ? { ...prev, name: trimmed } : prev
        );

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to rename request.'),
        };
      }
    },
    [setActiveRequest]
  );

  const duplicateSavedRequest = useCallback(
    async (requestId: string): Promise<ActionResult<SavedRequest>> => {
      try {
        const res = await apiRequest<{ request: SavedRequest }>(
          `/requests/${requestId}/duplicate`,
          { method: 'POST' }
        );
        await refreshCollections();
        return { ok: true, data: res.request };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to duplicate request.'),
        };
      }
    },
    [refreshCollections]
  );

  const deleteSavedRequest = useCallback(
    async (collectionId: string, requestId: string) => {
      await apiRequest<null>(`/requests/${requestId}`, { method: 'DELETE' });
      setCollections((prev) =>
        prev.map((col) =>
          col.id === collectionId
            ? {
                ...col,
                requests: col.requests.filter((req) => req.id !== requestId),
              }
            : col
        )
      );

      setActiveRequest((prev) =>
        prev.id === requestId ? { ...prev, collectionId: undefined } : prev
      );
    },
    [setActiveRequest]
  );

  const loadSavedRequest = useCallback(
    (savedRequest: SavedRequest) => {
      setActiveRequest({
        id: savedRequest.id,
        name: savedRequest.name,
        method: savedRequest.method,
        url: savedRequest.url,
        params: savedRequest.params.map((p) => ({ ...p })),
        headers: savedRequest.headers.map((h) => ({ ...h })),
        bodyType: savedRequest.bodyType,
        body: savedRequest.body,
        collectionId: savedRequest.collectionId,
        folderId: savedRequest.folderId ?? null,
        auth: savedRequest.auth ?? null,
      });
      setActiveResponse(null);
      setRequestError(null);
    },
    [setActiveRequest]
  );

  const importCollections = useCallback(
    async (
      incoming: ApiCollection[],
      strategy: DuplicateStrategy
    ): Promise<{ importedCount: number; skippedCount: number }> => {
      const { toAdd, skippedCount } = prepareCollectionsForImport(
        incoming,
        collections,
        strategy
      );

      for (const col of toAdd) {
        const created = await apiRequest<{ collection: ApiCollection }>(
          '/collections',
          {
            method: 'POST',
            body: { name: col.name, description: col.description ?? '' },
          }
        );

        for (const req of col.requests ?? []) {
          await apiRequest(`/collections/${created.collection.id}/requests`, {
            method: 'POST',
            body: {
              name: req.name,
              method: req.method,
              url: req.url,
              params: req.params ?? [],
              headers: req.headers ?? [],
              bodyType: req.bodyType ?? 'none',
              body: req.body ?? '',
            },
          });
        }
      }

      if (toAdd.length > 0) {
        await refreshCollections();
      }

      return {
        importedCount: toAdd.length,
        skippedCount,
      };
    },
    [collections, refreshCollections]
  );

  const addHistoryEntry = useCallback(
    (_entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => {
      void refreshHistory();
    },
    [refreshHistory]
  );

  const deleteHistoryEntry = useCallback(async (id: string) => {
    await apiRequest<null>(`/history/${id}`, { method: 'DELETE' });
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearHistory = useCallback(async () => {
    await apiRequest<{ deletedCount: number }>('/history', {
      method: 'DELETE',
    });
    setHistory([]);
  }, []);

  const restoreHistoryEntry = useCallback(
    async (
      entry: HistoryEntry
    ): Promise<{ requiresAuthReentry: boolean }> => {
      try {
        const detail = await apiRequest<{ entry: BackendHistoryDetail }>(
          `/history/${entry.id}`
        );
        const cfg = detail.entry.rerunConfig;
        setActiveRequest({
          id: `req-${Date.now()}`,
          name: cfg.url,
          method: cfg.method,
          url: cfg.url,
          params: cfg.params.map((p) => ({ ...p })),
          headers: cfg.headers.map((h) => ({ ...h })),
          bodyType: cfg.bodyType,
          body: cfg.body,
        });
        setActiveResponse(null);
        setRequestError(
          cfg.requiresAuthReentry
            ? {
                title: 'Authentication Re-entry Required',
                message:
                  'Credentials were stripped from stored history for security. Please re-enter authentication headers or tokens before sending.',
              }
            : null
        );
        return { requiresAuthReentry: cfg.requiresAuthReentry };
      } catch {
        setActiveRequest({
          id: `req-${Date.now()}`,
          name: entry.url,
          method: entry.method,
          url: entry.url,
          params: entry.params.map((p) => ({ ...p })),
          headers: entry.headers.map((h) => ({ ...h })),
          bodyType: entry.bodyType,
          body: entry.body,
        });
        setActiveResponse(null);
        setRequestError(null);
        return { requiresAuthReentry: Boolean(entry.requiresAuthReentry) };
      }
    },
    [setActiveRequest]
  );

  const setActiveEnvironmentId = useCallback(async (id: string) => {
    const nextId = id || null;
    setActiveEnvironmentIdState(id);
    try {
      await apiRequest('/environments/active', {
        method: 'PATCH',
        body: { environmentId: nextId },
      });
    } catch {
      // Revert on failure
    }
  }, []);

  const createEnvironment = useCallback(
    async (name: string): Promise<ActionResult<Environment>> => {
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Environment name cannot be empty.' };
      }

      try {
        const res = await apiRequest<{ environment: Environment }>(
          '/environments',
          {
            method: 'POST',
            body: { name: trimmed },
          }
        );
        const created: Environment = {
          ...res.environment,
          variables: [],
        };
        setEnvironments((prev) => [created, ...prev]);
        return { ok: true, data: created };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to create environment.'),
        };
      }
    },
    []
  );

  const renameEnvironment = useCallback(
    async (id: string, newName: string): Promise<ActionResult> => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Environment name cannot be empty.' };
      }

      try {
        await apiRequest(`/environments/${id}`, {
          method: 'PATCH',
          body: { name: trimmed },
        });
        setEnvironments((prev) =>
          prev.map((env) => (env.id === id ? { ...env, name: trimmed } : env))
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: extractErrorMessage(err, 'Failed to rename environment.'),
        };
      }
    },
    []
  );

  const deleteEnvironment = useCallback(
    async (id: string) => {
      await apiRequest<null>(`/environments/${id}`, { method: 'DELETE' });
      setEnvironments((prev) => prev.filter((env) => env.id !== id));
      setActiveEnvironmentIdState((prevId) => (prevId === id ? '' : prevId));
    },
    []
  );

  const syncEnvironmentVariables = useCallback(async (id: string) => {
    const targetVars = latestEnvVarsRef.current.get(id);
    if (!targetVars) return;

    try {
      const remoteRes = await apiRequest<{ environment: Environment }>(
        `/environments/${id}`
      );
      const remoteVars = remoteRes.environment.variables;
      const remoteById = new Map(remoteVars.map((v) => [v.id, v]));
      const remoteByKey = new Map(remoteVars.map((v) => [v.key, v]));

      const targetIds = new Set(targetVars.map((v) => v.id));
      const targetKeys = new Set(
        targetVars.map((v) => v.key.trim()).filter(Boolean)
      );

      for (const rv of remoteVars) {
        if (!targetIds.has(rv.id) && !targetKeys.has(rv.key)) {
          await apiRequest(`/environments/${id}/variables/${rv.id}`, {
            method: 'DELETE',
          });
        }
      }

      for (const v of targetVars) {
        const key = v.key.trim();
        if (!key || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) continue;

        const existing = remoteById.get(v.id) ?? remoteByKey.get(key);
        if (!existing) {
          await apiRequest(`/environments/${id}/variables`, {
            method: 'POST',
            body: {
              key,
              value: v.value,
              enabled: v.enabled,
              isSecret: Boolean(v.isSecret),
              description: v.description ?? null,
            },
          });
        } else if (
          existing.key !== key ||
          existing.value !== v.value ||
          existing.enabled !== v.enabled ||
          Boolean(existing.isSecret) !== Boolean(v.isSecret)
        ) {
          await apiRequest(`/environments/${id}/variables/${existing.id}`, {
            method: 'PATCH',
            body: {
              key,
              value: v.value,
              enabled: v.enabled,
              isSecret: Boolean(v.isSecret),
            },
          });
        }
      }

      const refreshed = await apiRequest<{ environment: Environment }>(
        `/environments/${id}`
      );
      const currentDrafts = (latestEnvVarsRef.current.get(id) ?? []).filter(
        (v) => !v.key.trim()
      );
      const mergedVars = [...refreshed.environment.variables, ...currentDrafts];
      setEnvironments((prev) =>
        prev.map((env) =>
          env.id === id ? { ...refreshed.environment, variables: mergedVars } : env
        )
      );
    } catch {
      // Keep local draft state intact if user is mid-edit or offline
    }
  }, []);

  const updateEnvironmentVariables = useCallback(
    async (id: string, variables: EnvironmentVariable[]) => {
      latestEnvVarsRef.current.set(id, variables);

      // Optimistic local state update for responsive table editing
      setEnvironments((prev) =>
        prev.map((env) => (env.id === id ? { ...env, variables } : env))
      );

      const existingTimer = envSyncTimersRef.current.get(id);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }

      const timerId = window.setTimeout(() => {
        envSyncTimersRef.current.delete(id);
        void syncEnvironmentVariables(id);
      }, 350);
      envSyncTimersRef.current.set(id, timerId);
    },
    [syncEnvironmentVariables]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      isBackendSyncing,
      migrationStatus,
      activeRequest,
      setActiveRequest,
      resetActiveRequest,
      activeResponse,
      setActiveResponse,
      isSending,
      setIsSending,
      requestError,
      setRequestError,
      collections,
      setCollections,
      refreshCollections,
      createCollection,
      renameCollection,
      deleteCollection,
      createFolder,
      renameFolder,
      deleteFolder,
      saveRequestToCollection,
      renameSavedRequest,
      duplicateSavedRequest,
      deleteSavedRequest,
      loadSavedRequest,
      importCollections,
      history,
      setHistory,
      refreshHistory,
      addHistoryEntry,
      deleteHistoryEntry,
      clearHistory,
      restoreHistoryEntry,
      environments,
      setEnvironments,
      refreshEnvironments,
      activeEnvironmentId,
      setActiveEnvironmentId,
      createEnvironment,
      renameEnvironment,
      deleteEnvironment,
      updateEnvironmentVariables,
      settings,
      setSettings,
      isSidebarOpen,
      setIsSidebarOpen,
      isCommandPaletteOpen,
      setIsCommandPaletteOpen,
    }),
    [
      isBackendSyncing,
      migrationStatus,
      activeRequest,
      setActiveRequest,
      resetActiveRequest,
      activeResponse,
      isSending,
      requestError,
      collections,
      refreshCollections,
      createCollection,
      renameCollection,
      deleteCollection,
      createFolder,
      renameFolder,
      deleteFolder,
      saveRequestToCollection,
      renameSavedRequest,
      duplicateSavedRequest,
      deleteSavedRequest,
      loadSavedRequest,
      importCollections,
      history,
      refreshHistory,
      addHistoryEntry,
      deleteHistoryEntry,
      clearHistory,
      restoreHistoryEntry,
      environments,
      refreshEnvironments,
      activeEnvironmentId,
      setActiveEnvironmentId,
      createEnvironment,
      renameEnvironment,
      deleteEnvironment,
      updateEnvironmentVariables,
      settings,
      setSettings,
      isSidebarOpen,
      isCommandPaletteOpen,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
