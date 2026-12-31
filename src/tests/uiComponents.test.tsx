import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthScreen } from '../components/auth/AuthScreen';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { AuthProvider } from '../context/AuthContext';
import { resolveRequestVariables } from '../utils/requestUtils';

function ThrowOnRender(): never {
  throw new Error('Simulated render crash with secret_stack_detail');
}

describe('Frontend UI Hardening & Variable Resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('ErrorBoundary catches render errors without leaking stack details and supports Try Again', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ThrowOnRender />
      </ErrorBoundary>
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).not.toHaveTextContent('secret_stack_detail');
    expect(screen.getByText('Try Again')).toBeInTheDocument();
    expect(screen.getByText('Reload Page')).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('AuthScreen switches between Sign In and Create Account and displays auth errors', async () => {
    vi.spyOn(globalThis, 'fetch')
      // Initial /auth/me -> 401
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, message: 'Unauthorized', errors: [] }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // Login attempt -> 401
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Invalid email or password',
            errors: [],
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );

    render(
      <AuthProvider>
        <AuthScreen />
      </AuthProvider>
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Create Account' }));
    expect(screen.getByLabelText('Full Name')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Sign In' }));
    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'WrongPass1' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Invalid email or password'
      );
    });
  });

  it('resolveRequestVariables ignores disabled variables, reports undefined ones, and preserves original request', () => {
    const req = {
      id: 'r1',
      name: 'Test',
      method: 'POST' as const,
      url: '{{BASE_URL}}/users',
      params: [{ id: 'p1', key: 'env', value: '{{ENV}}', enabled: true }],
      headers: [{ id: 'h1', key: 'X-Key', value: '{{SECRET}}', enabled: true }],
      bodyType: 'json' as const,
      body: '{"key":"{{SECRET}}"}',
    };

    const okRes = resolveRequestVariables(req, {
      id: 'e1',
      name: 'Prod',
      variables: [
        { id: 'v1', key: 'BASE_URL', value: 'https://api.example.com', enabled: true },
        { id: 'v2', key: 'ENV', value: 'prod', enabled: true },
        { id: 'v3', key: 'SECRET', value: 's3cr3t', enabled: true },
      ],
    });

    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.url).toBe('https://api.example.com/users');
      expect(okRes.params[0].value).toBe('prod');
      expect(okRes.headers[0].value).toBe('s3cr3t');
      expect(okRes.body).toBe('{"key":"s3cr3t"}');
    }
    // Original request remains untouched
    expect(req.url).toBe('{{BASE_URL}}/users');

    // Disabled variable must fail resolution
    const disabledRes = resolveRequestVariables(req, {
      id: 'e1',
      name: 'Prod',
      variables: [
        { id: 'v1', key: 'BASE_URL', value: 'https://api.example.com', enabled: false },
      ],
    });
    expect(disabledRes.ok).toBe(false);
  });
});
