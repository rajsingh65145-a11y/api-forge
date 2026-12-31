import { apiRequest } from '../services/apiClient';
import type { ApiCollection, Environment } from '../types/api';

const MIGRATION_KEY_PREFIX = 'apiforge.migration.v1.';

export interface MigrationState {
  completed: boolean;
  collectionIdMap: Record<string, string>;
  migratedRequestSourceIds: string[];
  environmentIdMap: Record<string, string>;
  migratedVariableKeys: Record<string, string[]>;
  activeEnvironmentMigrated: boolean;
  lastError?: string;
  completedAt?: string;
}

export interface MigrationResult {
  ran: boolean;
  completed: boolean;
  collectionsMigrated: number;
  environmentsMigrated: number;
  error?: string;
}

const inFlightMigrations = new Map<string, Promise<MigrationResult>>();

function createEmptyState(): MigrationState {
  return {
    completed: false,
    collectionIdMap: {},
    migratedRequestSourceIds: [],
    environmentIdMap: {},
    migratedVariableKeys: {},
    activeEnvironmentMigrated: false,
  };
}

function getMigrationState(userId: string): MigrationState {
  try {
    const raw = window.localStorage.getItem(`${MIGRATION_KEY_PREFIX}${userId}`);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as Partial<MigrationState>;
    return {
      completed: Boolean(parsed.completed),
      collectionIdMap:
        parsed.collectionIdMap && typeof parsed.collectionIdMap === 'object'
          ? parsed.collectionIdMap
          : {},
      migratedRequestSourceIds: Array.isArray(parsed.migratedRequestSourceIds)
        ? parsed.migratedRequestSourceIds
        : [],
      environmentIdMap:
        parsed.environmentIdMap && typeof parsed.environmentIdMap === 'object'
          ? parsed.environmentIdMap
          : {},
      migratedVariableKeys:
        parsed.migratedVariableKeys &&
        typeof parsed.migratedVariableKeys === 'object'
          ? parsed.migratedVariableKeys
          : {},
      activeEnvironmentMigrated: Boolean(parsed.activeEnvironmentMigrated),
      lastError: parsed.lastError,
      completedAt: parsed.completedAt,
    };
  } catch {
    return createEmptyState();
  }
}

function saveMigrationState(userId: string, state: MigrationState): void {
  try {
    window.localStorage.setItem(
      `${MIGRATION_KEY_PREFIX}${userId}`,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function makeUniqueName(baseName: string, usedNamesLower: Set<string>): string {
  const trimmed = baseName.trim() || 'Migrated Item';
  if (!usedNamesLower.has(trimmed.toLowerCase())) {
    return trimmed;
  }
  let candidate = `${trimmed} (Local)`;
  let counter = 2;
  while (usedNamesLower.has(candidate.toLowerCase())) {
    candidate = `${trimmed} (Local ${counter})`;
    counter += 1;
  }
  return candidate;
}

async function executeMigration(userId: string): Promise<MigrationResult> {
  const state = getMigrationState(userId);
  if (state.completed) {
    return {
      ran: false,
      completed: true,
      collectionsMigrated: 0,
      environmentsMigrated: 0,
    };
  }

  const localCollections =
    readLocalJson<ApiCollection[]>('apiforge.collections') ?? [];
  const localEnvironments =
    readLocalJson<Environment[]>('apiforge.environments') ?? [];
  const localActiveEnvId = readLocalJson<string>('apiforge.activeEnvironmentId');

  if (localCollections.length === 0 && localEnvironments.length === 0) {
    saveMigrationState(userId, {
      ...state,
      completed: true,
      completedAt: new Date().toISOString(),
      lastError: undefined,
    });
    return {
      ran: true,
      completed: true,
      collectionsMigrated: 0,
      environmentsMigrated: 0,
    };
  }

  let collectionsMigrated = 0;
  let environmentsMigrated = 0;

  try {
    const [existingColsData, existingEnvsData] = await Promise.all([
      apiRequest<{ collections: Array<{ id: string; name: string }> }>(
        '/collections'
      ),
      apiRequest<{ environments: Array<{ id: string; name: string }> }>(
        '/environments'
      ),
    ]);

    const existingColIds = new Set(existingColsData.collections.map((c) => c.id));
    const existingColNames = new Set(
      existingColsData.collections.map((c) => c.name.trim().toLowerCase())
    );
    const existingEnvIds = new Set(existingEnvsData.environments.map((e) => e.id));
    const existingEnvNames = new Set(
      existingEnvsData.environments.map((e) => e.name.trim().toLowerCase())
    );

    // 1. Migrate collections & their saved requests with per-item checkpoints
    for (const col of localCollections) {
      let backendColId = state.collectionIdMap[col.id];

      if (!backendColId || !existingColIds.has(backendColId)) {
        const uniqueName = makeUniqueName(
          col.name || 'Migrated Collection',
          existingColNames
        );
        const createdCol = await apiRequest<{
          collection: { id: string; name: string };
        }>('/collections', {
          method: 'POST',
          body: {
            name: uniqueName,
            description: col.description ?? '',
          },
        });

        backendColId = createdCol.collection.id;
        existingColIds.add(backendColId);
        existingColNames.add(uniqueName.toLowerCase());
        state.collectionIdMap[col.id] = backendColId;
        saveMigrationState(userId, state);
        collectionsMigrated += 1;
      }

      for (const req of col.requests ?? []) {
        if (state.migratedRequestSourceIds.includes(req.id)) {
          continue;
        }

        await apiRequest(`/collections/${backendColId}/requests`, {
          method: 'POST',
          body: {
            name: req.name.trim() || 'Untitled Request',
            method: req.method,
            url: req.url ?? '',
            params: req.params ?? [],
            headers: req.headers ?? [],
            bodyType: req.bodyType ?? 'none',
            body: req.body ?? '',
          },
        });

        state.migratedRequestSourceIds.push(req.id);
        saveMigrationState(userId, state);
      }
    }

    // 2. Migrate environments & their variables with per-item checkpoints
    for (const env of localEnvironments) {
      let backendEnvId = state.environmentIdMap[env.id];

      if (!backendEnvId || !existingEnvIds.has(backendEnvId)) {
        const uniqueEnvName = makeUniqueName(
          env.name || 'Migrated Environment',
          existingEnvNames
        );
        const createdEnv = await apiRequest<{
          environment: { id: string; name: string };
        }>('/environments', {
          method: 'POST',
          body: { name: uniqueEnvName },
        });

        backendEnvId = createdEnv.environment.id;
        existingEnvIds.add(backendEnvId);
        existingEnvNames.add(uniqueEnvName.toLowerCase());
        state.environmentIdMap[env.id] = backendEnvId;
        saveMigrationState(userId, state);
        environmentsMigrated += 1;
      }

      const migratedKeysForEnv = new Set(
        state.migratedVariableKeys[env.id] ?? []
      );

      for (const variable of env.variables ?? []) {
        const key = variable.key.trim();
        if (!key || migratedKeysForEnv.has(key)) continue;

        await apiRequest(`/environments/${backendEnvId}/variables`, {
          method: 'POST',
          body: {
            key,
            value: variable.value ?? '',
            enabled: variable.enabled ?? true,
            isSecret: Boolean(variable.isSecret),
            description: variable.description ?? null,
          },
        });

        migratedKeysForEnv.add(key);
        state.migratedVariableKeys[env.id] = Array.from(migratedKeysForEnv);
        saveMigrationState(userId, state);
      }
    }

    // 3. Migrate active environment selection once
    if (localActiveEnvId && !state.activeEnvironmentMigrated) {
      const backendActiveId = state.environmentIdMap[localActiveEnvId];
      if (backendActiveId) {
        await apiRequest('/environments/active', {
          method: 'PATCH',
          body: { environmentId: backendActiveId },
        });
      }
      state.activeEnvironmentMigrated = true;
      saveMigrationState(userId, state);
    }

    saveMigrationState(userId, {
      ...state,
      completed: true,
      completedAt: new Date().toISOString(),
      lastError: undefined,
    });

    return {
      ran: true,
      completed: true,
      collectionsMigrated,
      environmentsMigrated,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : 'LocalStorage migration failed.';
    saveMigrationState(userId, {
      ...state,
      completed: false,
      lastError: errorMessage,
    });
    return {
      ran: true,
      completed: false,
      collectionsMigrated,
      environmentsMigrated,
      error: errorMessage,
    };
  }
}

export function runLocalStorageMigration(
  userId: string
): Promise<MigrationResult> {
  const existing = inFlightMigrations.get(userId);
  if (existing) {
    return existing;
  }

  const promise = executeMigration(userId).finally(() => {
    inFlightMigrations.delete(userId);
  });
  inFlightMigrations.set(userId, promise);
  return promise;
}
