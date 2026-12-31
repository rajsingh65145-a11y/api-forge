import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runLocalStorageMigration } from '../utils/localStorageMigration';

function jsonResponse(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({ success: status < 400, message: 'ok', data }),
    { status, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('localStorageMigration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.cookie = 'apiforge_csrf=test-csrf-token';
  });

  it('migrates collections, requests, environments, variables, and active env while preserving legacy keys and retrying safely without duplicates', async () => {
    const legacyCollections = [
      {
        id: 'local-col-1',
        name: 'Demo API',
        description: 'Local demo',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        requests: [
          {
            id: 'local-req-1',
            collectionId: 'local-col-1',
            name: 'Get Users',
            method: 'GET',
            url: 'https://api.example.com/users',
            params: [],
            headers: [],
            bodyType: 'none',
            body: '',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'local-req-2',
            collectionId: 'local-col-1',
            name: 'Create User',
            method: 'POST',
            url: 'https://api.example.com/users',
            params: [],
            headers: [],
            bodyType: 'json',
            body: '{"name":"Alice"}',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    ];

    const legacyEnvironments = [
      {
        id: 'local-env-1',
        name: 'Dev',
        variables: [
          { id: 'v1', key: 'BASE_URL', value: 'https://dev.api.com', enabled: true },
        ],
      },
    ];

    window.localStorage.setItem(
      'apiforge.collections',
      JSON.stringify(legacyCollections)
    );
    window.localStorage.setItem(
      'apiforge.environments',
      JSON.stringify(legacyEnvironments)
    );
    window.localStorage.setItem(
      'apiforge.activeEnvironmentId',
      JSON.stringify('local-env-1')
    );

    // First attempt: Demo API already exists on backend (different contents),
    // creates "Demo API (Local)", saves 1st request, then fails on 2nd request.
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ collections: [{ id: 'existing-col', name: 'Demo API' }] })
      )
      .mockResolvedValueOnce(jsonResponse({ environments: [] }))
      .mockResolvedValueOnce(
        jsonResponse(
          { collection: { id: 'backend-col-1', name: 'Demo API (Local)' } },
          201
        )
      )
      .mockResolvedValueOnce(jsonResponse({ request: { id: 'backend-req-1' } }, 201))
      .mockRejectedValueOnce(new Error('Temporary network failure'));

    const firstAttempt = await runLocalStorageMigration('user-A');
    expect(firstAttempt.completed).toBe(false);
    expect(firstAttempt.collectionsMigrated).toBe(1);

    // Retry: must NOT recreate "Demo API (Local)" or "backend-req-1";
    // must only migrate "local-req-2" and environments.
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          collections: [
            { id: 'existing-col', name: 'Demo API' },
            { id: 'backend-col-1', name: 'Demo API (Local)' },
          ],
        })
      )
      .mockResolvedValueOnce(jsonResponse({ environments: [] }))
      .mockResolvedValueOnce(jsonResponse({ request: { id: 'backend-req-2' } }, 201))
      .mockResolvedValueOnce(
        jsonResponse({ environment: { id: 'backend-env-1', name: 'Dev' } }, 201)
      )
      .mockResolvedValueOnce(
        jsonResponse({ variable: { id: 'backend-var-1' } }, 201)
      )
      .mockResolvedValueOnce(jsonResponse({ activeEnvironment: { id: 'backend-env-1' } }));

    const retryAttempt = await runLocalStorageMigration('user-A');
    expect(retryAttempt.completed).toBe(true);
    expect(retryAttempt.collectionsMigrated).toBe(0);
    expect(retryAttempt.environmentsMigrated).toBe(1);

    // Legacy LocalStorage keys must remain untouched
    expect(window.localStorage.getItem('apiforge.collections')).not.toBeNull();
    expect(window.localStorage.getItem('apiforge.environments')).not.toBeNull();
    expect(
      window.localStorage.getItem('apiforge.activeEnvironmentId')
    ).not.toBeNull();

    // Migration state is isolated per user
    expect(window.localStorage.getItem('apiforge.migration.v1.user-A')).toContain(
      '"completed":true'
    );
    expect(window.localStorage.getItem('apiforge.migration.v1.user-B')).toBeNull();
  });
});
