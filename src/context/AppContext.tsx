import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import type {
  ApiCollection,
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

const DEFAULT_REQUEST: ApiRequest = {
  id: 'req-default',
  name: 'Get Users',
  method: 'GET',
  url: 'https://jsonplaceholder.typicode.com/users?_limit=5',
  params: [
    { id: 'param-1', key: '_limit', value: '5', enabled: true, description: 'Limit results' },
  ],
  headers: [
    { id: 'hdr-1', key: 'Accept', value: 'application/json', enabled: true },
    { id: 'hdr-2', key: 'Content-Type', value: 'application/json', enabled: true },
  ],
  bodyType: 'none',
  body: '{\n  "name": "APIForge",\n  "version": "0.1.0"\n}',
};

const DEFAULT_COLLECTIONS: ApiCollection[] = [
  {
    id: 'col-1',
    name: 'JSONPlaceholder Demo',
    description: 'Sample REST endpoints for quick testing.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    requests: [
      {
        id: 'saved-req-1',
        collectionId: 'col-1',
        name: 'List Users',
        method: 'GET',
        url: 'https://jsonplaceholder.typicode.com/users?_limit=5',
        params: [
          { id: 'param-1', key: '_limit', value: '5', enabled: true },
        ],
        headers: [
          { id: 'hdr-1', key: 'Accept', value: 'application/json', enabled: true },
        ],
        bodyType: 'none',
        body: '',
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'saved-req-2',
        collectionId: 'col-1',
        name: 'Create Post',
        method: 'POST',
        url: 'https://jsonplaceholder.typicode.com/posts',
        params: [],
        headers: [
          { id: 'hdr-1', key: 'Content-Type', value: 'application/json', enabled: true },
        ],
        bodyType: 'json',
        body: '{\n  "title": "APIForge Test",\n  "body": "Hello from APIForge",\n  "userId": 1\n}',
        updatedAt: new Date().toISOString(),
      },
    ],
  },
];

const DEFAULT_ENVIRONMENTS: Environment[] = [
  {
    id: 'env-dev',
    name: 'Development',
    variables: [
      { id: 'v1', key: 'BASE_URL', value: 'http://localhost:3000/api', enabled: true },
      { id: 'v2', key: 'API_KEY', value: 'dev_key_placeholder', enabled: true },
    ],
  },
  {
    id: 'env-prod',
    name: 'Production',
    variables: [
      { id: 'v3', key: 'BASE_URL', value: 'https://api.apiforge.dev', enabled: true },
      { id: 'v4', key: 'API_KEY', value: 'prod_key_placeholder', enabled: true },
    ],
  },
];

const DEFAULT_HISTORY: HistoryEntry[] = [];
const MAX_HISTORY_ENTRIES = 100;

function isValidHistoryArray(value: unknown): value is HistoryEntry[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as HistoryEntry).id === 'string' &&
      typeof (item as HistoryEntry).method === 'string' &&
      typeof (item as HistoryEntry).url === 'string' &&
      typeof (item as HistoryEntry).timestamp === 'string' &&
      typeof (item as HistoryEntry).timeMs === 'number' &&
      Array.isArray((item as HistoryEntry).params) &&
      Array.isArray((item as HistoryEntry).headers)
  );
}

const DEFAULT_SETTINGS: AppSettings = {
  requestTimeoutMs: 10000,
  followRedirects: true,
  prettyPrintJson: true,
  editorFontSize: 'md',
};

function isValidCollectionsArray(value: unknown): value is ApiCollection[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as ApiCollection).id === 'string' &&
      typeof (item as ApiCollection).name === 'string' &&
      Array.isArray((item as ApiCollection).requests)
  );
}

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

function isValidEnvironmentsArray(value: unknown): value is Environment[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Environment).id === 'string' &&
      typeof (item as Environment).name === 'string' &&
      Array.isArray((item as Environment).variables)
  );
}

function isValidString(value: unknown): value is string {
  return typeof value === 'string';
}

export interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

interface AppContextValue {
  activeRequest: ApiRequest;
  setActiveRequest: (request: ApiRequest | ((prev: ApiRequest) => ApiRequest)) => void;
  resetActiveRequest: () => void;
  activeResponse: ApiResponse | null;
  setActiveResponse: (response: ApiResponse | null) => void;
  isSending: boolean;
  setIsSending: (sending: boolean) => void;
  requestError: RequestError | null;
  setRequestError: (error: RequestError | null) => void;
  collections: ApiCollection[];
  setCollections: (collections: ApiCollection[] | ((prev: ApiCollection[]) => ApiCollection[])) => void;
  createCollection: (name: string, description?: string) => ActionResult<ApiCollection>;
  renameCollection: (collectionId: string, newName: string) => ActionResult;
  deleteCollection: (collectionId: string) => void;
  saveRequestToCollection: (
    collectionId: string,
    requestName: string,
    request: ApiRequest
  ) => ActionResult<SavedRequest>;
  renameSavedRequest: (
    collectionId: string,
    requestId: string,
    newName: string
  ) => ActionResult;
  deleteSavedRequest: (collectionId: string, requestId: string) => void;
  loadSavedRequest: (savedRequest: SavedRequest) => void;
  importCollections: (
    incoming: ApiCollection[],
    strategy: DuplicateStrategy
  ) => { importedCount: number; skippedCount: number };
  history: HistoryEntry[];
  setHistory: (history: HistoryEntry[] | ((prev: HistoryEntry[]) => HistoryEntry[])) => void;
  addHistoryEntry: (entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => void;
  deleteHistoryEntry: (id: string) => void;
  clearHistory: () => void;
  restoreHistoryEntry: (entry: HistoryEntry) => void;
  environments: Environment[];
  setEnvironments: (envs: Environment[] | ((prev: Environment[]) => Environment[])) => void;
  activeEnvironmentId: string;
  setActiveEnvironmentId: (id: string) => void;
  createEnvironment: (name: string) => ActionResult<Environment>;
  renameEnvironment: (id: string, newName: string) => ActionResult;
  deleteEnvironment: (id: string) => void;
  updateEnvironmentVariables: (id: string, variables: EnvironmentVariable[]) => void;
  settings: AppSettings;
  setSettings: (settings: AppSettings | ((prev: AppSettings) => AppSettings)) => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const [activeRequest, setActiveRequest] = useLocalStorage<ApiRequest>(
    'apiforge.activeRequest',
    DEFAULT_REQUEST,
    isValidApiRequest
  );
  const [activeResponse, setActiveResponse] = useState<ApiResponse | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [requestError, setRequestError] = useState<RequestError | null>(null);
  const [collections, setCollections] = useLocalStorage<ApiCollection[]>(
    'apiforge.collections',
    DEFAULT_COLLECTIONS,
    isValidCollectionsArray
  );
  const [history, setHistory] = useLocalStorage<HistoryEntry[]>(
    'apiforge.history',
    DEFAULT_HISTORY,
    isValidHistoryArray
  );
  const [environments, setEnvironments] = useLocalStorage<Environment[]>(
    'apiforge.environments',
    DEFAULT_ENVIRONMENTS,
    isValidEnvironmentsArray
  );
  const [activeEnvironmentId, setActiveEnvironmentId] = useLocalStorage<string>(
    'apiforge.activeEnvironmentId',
    DEFAULT_ENVIRONMENTS[0].id,
    isValidString
  );
  const [settings, setSettings] = useLocalStorage<AppSettings>(
    'apiforge.settings',
    DEFAULT_SETTINGS
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  const resetActiveRequest = useCallback(() => {
    setActiveRequest({
      id: `req-${Date.now()}`,
      name: 'Untitled Request',
      method: 'GET',
      url: '',
      params: [],
      headers: [
        { id: `hdr-${Date.now()}-1`, key: 'Accept', value: 'application/json', enabled: true },
      ],
      bodyType: 'none',
      body: '',
    });
    setActiveResponse(null);
    setRequestError(null);
  }, [setActiveRequest]);

  const createCollection = useCallback(
    (name: string, description = ''): ActionResult<ApiCollection> => {
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Collection name cannot be empty.' };
      }

      const now = new Date().toISOString();
      const newCollection: ApiCollection = {
        id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        description: description.trim(),
        requests: [],
        createdAt: now,
        updatedAt: now,
      };

      setCollections((prev) => [...prev, newCollection]);
      return { ok: true, data: newCollection };
    },
    [setCollections]
  );

  const renameCollection = useCallback(
    (collectionId: string, newName: string): ActionResult => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Collection name cannot be empty.' };
      }

      const now = new Date().toISOString();
      setCollections((prev) =>
        prev.map((col) =>
          col.id === collectionId
            ? { ...col, name: trimmed, updatedAt: now }
            : col
        )
      );
      return { ok: true };
    },
    [setCollections]
  );

  const deleteCollection = useCallback(
    (collectionId: string) => {
      setCollections((prev) => prev.filter((col) => col.id !== collectionId));
      setActiveRequest((prev) =>
        prev.collectionId === collectionId
          ? { ...prev, collectionId: undefined }
          : prev
      );
    },
    [setCollections, setActiveRequest]
  );

  const saveRequestToCollection = useCallback(
    (
      collectionId: string,
      requestName: string,
      request: ApiRequest
    ): ActionResult<SavedRequest> => {
      const trimmedName = requestName.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Request name cannot be empty.' };
      }

      const targetExists = collections.some((col) => col.id === collectionId);
      if (!targetExists) {
        return { ok: false, error: 'Please select a valid collection.' };
      }

      const now = new Date().toISOString();
      const savedRequest: SavedRequest = {
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        collectionId,
        name: trimmedName,
        method: request.method,
        url: request.url,
        params: request.params.map((p) => ({ ...p })),
        headers: request.headers.map((h) => ({ ...h })),
        bodyType: request.bodyType,
        body: request.body,
        updatedAt: now,
      };

      setCollections((prev) =>
        prev.map((col) =>
          col.id === collectionId
            ? {
                ...col,
                requests: [...col.requests, savedRequest],
                updatedAt: now,
              }
            : col
        )
      );

      setActiveRequest((prev) => ({
        ...prev,
        id: savedRequest.id,
        name: savedRequest.name,
        collectionId,
      }));

      return { ok: true, data: savedRequest };
    },
    [collections, setCollections, setActiveRequest]
  );

  const renameSavedRequest = useCallback(
    (collectionId: string, requestId: string, newName: string): ActionResult => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Request name cannot be empty.' };
      }

      const now = new Date().toISOString();
      setCollections((prev) =>
        prev.map((col) =>
          col.id === collectionId
            ? {
                ...col,
                updatedAt: now,
                requests: col.requests.map((req) =>
                  req.id === requestId
                    ? { ...req, name: trimmed, updatedAt: now }
                    : req
                ),
              }
            : col
        )
      );

      setActiveRequest((prev) =>
        prev.id === requestId ? { ...prev, name: trimmed } : prev
      );

      return { ok: true };
    },
    [setCollections, setActiveRequest]
  );

  const deleteSavedRequest = useCallback(
    (collectionId: string, requestId: string) => {
      const now = new Date().toISOString();
      setCollections((prev) =>
        prev.map((col) =>
          col.id === collectionId
            ? {
                ...col,
                updatedAt: now,
                requests: col.requests.filter((req) => req.id !== requestId),
              }
            : col
        )
      );

      setActiveRequest((prev) =>
        prev.id === requestId ? { ...prev, collectionId: undefined } : prev
      );
    },
    [setCollections, setActiveRequest]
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
      });
      setActiveResponse(null);
      setRequestError(null);
    },
    [setActiveRequest]
  );

  const importCollections = useCallback(
    (
      incoming: ApiCollection[],
      strategy: DuplicateStrategy
    ): { importedCount: number; skippedCount: number } => {
      const { toAdd, skippedCount } = prepareCollectionsForImport(
        incoming,
        collections,
        strategy
      );

      if (toAdd.length > 0) {
        setCollections((prev) => [...prev, ...toAdd]);
      }

      return {
        importedCount: toAdd.length,
        skippedCount,
      };
    },
    [collections, setCollections]
  );

  const addHistoryEntry = useCallback(
    (entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => {
      const newEntry: HistoryEntry = {
        ...entry,
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        params: entry.params.map((p) => ({ ...p })),
        headers: entry.headers.map((h) => ({ ...h })),
      };
      setHistory((prev) => [newEntry, ...prev].slice(0, MAX_HISTORY_ENTRIES));
    },
    [setHistory]
  );

  const deleteHistoryEntry = useCallback(
    (id: string) => {
      setHistory((prev) => prev.filter((item) => item.id !== id));
    },
    [setHistory]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, [setHistory]);

  const restoreHistoryEntry = useCallback(
    (entry: HistoryEntry) => {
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
    },
    [setActiveRequest]
  );

  const createEnvironment = useCallback(
    (name: string): ActionResult<Environment> => {
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Environment name cannot be empty.' };
      }

      const newEnv: Environment = {
        id: `env-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        variables: [],
      };

      setEnvironments((prev) => [...prev, newEnv]);
      setActiveEnvironmentId((prevId) => prevId || newEnv.id);
      return { ok: true, data: newEnv };
    },
    [setEnvironments, setActiveEnvironmentId]
  );

  const renameEnvironment = useCallback(
    (id: string, newName: string): ActionResult => {
      const trimmed = newName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Environment name cannot be empty.' };
      }

      setEnvironments((prev) =>
        prev.map((env) => (env.id === id ? { ...env, name: trimmed } : env))
      );
      return { ok: true };
    },
    [setEnvironments]
  );

  const deleteEnvironment = useCallback(
    (id: string) => {
      setEnvironments((prev) => {
        const remaining = prev.filter((env) => env.id !== id);
        if (activeEnvironmentId === id) {
          setActiveEnvironmentId(remaining[0]?.id ?? '');
        }
        return remaining;
      });
    },
    [activeEnvironmentId, setEnvironments, setActiveEnvironmentId]
  );

  const updateEnvironmentVariables = useCallback(
    (id: string, variables: EnvironmentVariable[]) => {
      setEnvironments((prev) =>
        prev.map((env) => (env.id === id ? { ...env, variables } : env))
      );
    },
    [setEnvironments]
  );

  const value = useMemo<AppContextValue>(
    () => ({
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
      createCollection,
      renameCollection,
      deleteCollection,
      saveRequestToCollection,
      renameSavedRequest,
      deleteSavedRequest,
      loadSavedRequest,
      importCollections,
      history,
      setHistory,
      addHistoryEntry,
      deleteHistoryEntry,
      clearHistory,
      restoreHistoryEntry,
      environments,
      setEnvironments,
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
      activeRequest,
      setActiveRequest,
      resetActiveRequest,
      activeResponse,
      isSending,
      requestError,
      collections,
      setCollections,
      createCollection,
      renameCollection,
      deleteCollection,
      saveRequestToCollection,
      renameSavedRequest,
      deleteSavedRequest,
      loadSavedRequest,
      importCollections,
      history,
      setHistory,
      addHistoryEntry,
      deleteHistoryEntry,
      clearHistory,
      restoreHistoryEntry,
      environments,
      setEnvironments,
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
