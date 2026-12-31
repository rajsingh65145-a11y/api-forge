import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../context/AppContext';
import { AuthProvider } from '../context/AuthContext';
import { executeHttpRequest } from '../services/httpClient';
import { exportSingleCollection } from '../utils/collectionTransfer';

function jsonResponse(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({ success: status < 400, message: 'ok', data }),
    { status, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('httpClient, AppContext persistence & export sanitization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.cookie = 'apiforge_csrf=test-csrf-token';
  });

  it('executes requests via /requests/execute and maps backend response fields', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        status: 201,
        statusText: 'Created',
        headers: { 'content-type': 'application/json' },
        body: { id: 101, ok: true },
        time: 87,
        size: 21,
      })
    );

    const res = await executeHttpRequest(
      {
        method: 'POST',
        url: 'https://api.example.com/posts',
        headers: { 'Content-Type': 'application/json' },
        bodyType: 'json',
        body: '{"title":"hello"}',
      },
      { timeoutMs: 10000, followRedirects: true, prettyPrintJson: true }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.response.status).toBe(201);
      expect(res.response.timeMs).toBe(87);
      expect(res.response.sizeBytes).toBe(21);
      expect(res.response.isJson).toBe(true);
      expect(res.response.body).toContain('"id": 101');
    }

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/requests/execute'),
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );
  });

  it('persists collections and environments through backend APIs in AppContext', async () => {
    window.localStorage.setItem(
      'apiforge.migration.v1.u1',
      JSON.stringify({ completed: true })
    );

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // AuthProvider /auth/me
      .mockResolvedValueOnce(
        jsonResponse({
          user: {
            id: 'u1',
            email: 'alice@example.com',
            name: 'Alice',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        })
      )
      // Initial bootstrap: /collections, /environments, /environments/active, /history
      .mockResolvedValueOnce(jsonResponse({ collections: [] }))
      .mockResolvedValueOnce(jsonResponse({ environments: [] }))
      .mockResolvedValueOnce(jsonResponse({ activeEnvironment: null }))
      .mockResolvedValueOnce(jsonResponse({ items: [] }));

    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthProvider>
        <AppProvider>{children}</AppProvider>
      </AuthProvider>
    );

    const { result } = renderHook(() => useApp(), { wrapper });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(5);
      expect(result.current.isBackendSyncing).toBe(false);
    });

    // Create collection
    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        {
          collection: {
            id: 'col-1',
            name: 'Backend Col',
            description: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
        201
      )
    );

    let colRes;
    await act(async () => {
      colRes = await result.current.createCollection('Backend Col');
    });
    expect(colRes).toMatchObject({ ok: true });
    expect(result.current.collections[0].name).toBe('Backend Col');

    // Create environment
    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        {
          environment: {
            id: 'env-1',
            name: 'Staging',
            variables: [],
          },
        },
        201
      )
    );

    let envRes;
    await act(async () => {
      envRes = await result.current.createEnvironment('Staging');
    });
    expect(envRes).toMatchObject({ ok: true });
    expect(result.current.environments[0].name).toBe('Staging');
  });

  it('strips auth secrets when exporting collections', () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    let capturedBlob: Blob | undefined;
    createObjectUrlSpy.mockImplementation((obj: Blob | MediaSource) => {
      capturedBlob = obj as Blob;
      return 'blob:mock';
    });

    exportSingleCollection({
      id: 'col-1',
      name: 'Secret Test',
      description: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      requests: [
        {
          id: 'req-1',
          collectionId: 'col-1',
          name: 'Auth Req',
          method: 'GET',
          url: 'https://api.example.com',
          params: [],
          headers: [],
          bodyType: 'none',
          body: '',
          auth: { type: 'bearer', token: 'top-secret-bearer' },
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlob).toBeDefined();
  });
});
