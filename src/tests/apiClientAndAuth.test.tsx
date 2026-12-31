import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest, clearInMemoryCsrfToken, onUnauthorized } from '../services/apiClient';

function AuthProbe() {
  const { user, isAuthLoading, login, logout } = useAuth();
  if (isAuthLoading) return <div>loading</div>;
  return (
    <div>
      <div data-testid="user-email">{user ? user.email : 'anonymous'}</div>
      <button onClick={() => void login('alice@example.com', 'Password123')}>
        do-login
      </button>
      <button onClick={() => void logout()}>do-logout</button>
    </div>
  );
}

describe('apiClient & AuthContext', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.cookie = 'apiforge_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    clearInMemoryCsrfToken();
  });

  it('sends credentials: "include" and notifies unauthorized listeners on 401', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, message: 'Unauthorized', errors: [] }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const listener = vi.fn();
    const unsub = onUnauthorized(listener);

    await expect(apiRequest('/collections')).rejects.toBeInstanceOf(ApiClientError);

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/collections'),
      expect.objectContaining({ credentials: 'include' })
    );
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('restores session via /auth/me, logs in, and logs out without storing tokens in localStorage', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: 'Current user retrieved',
            data: {
              user: {
                id: 'u1',
                email: 'alice@example.com',
                name: 'Alice',
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, message: 'Logout successful', data: null }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-email')).toHaveTextContent(
        'alice@example.com'
      );
    });

    expect(window.localStorage.length).toBe(0);

    screen.getByText('do-logout').click();

    await waitFor(() => {
      expect(screen.getByTestId('user-email')).toHaveTextContent('anonymous');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/me'),
      expect.objectContaining({ credentials: 'include' })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );
  });

  it('fetches CSRF token via /auth/csrf into memory when cookie is unreadable and sends X-CSRF-Token', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: 'CSRF token issued',
            data: { csrfToken: 'mem-csrf-token-123' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: 'Created',
            data: { collection: { id: 'c1', name: 'Test' } },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )
      );

    await apiRequest('/collections', { method: 'POST', body: { name: 'Test' } });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('/auth/csrf'),
      expect.objectContaining({ method: 'GET', credentials: 'include' })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/collections'),
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: expect.objectContaining({
          'X-CSRF-Token': 'mem-csrf-token-123',
        }),
      })
    );
    expect(window.localStorage.length).toBe(0);
  });
});
