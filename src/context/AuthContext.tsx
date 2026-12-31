import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiClientError,
  apiRequest,
  onUnauthorized,
} from '../services/apiClient';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  login: (email: string, password: string) => Promise<boolean>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: AuthUser }>('/auth/me', {
        suppressUnauthorizedEvent: true,
      });
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setIsAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    return onUnauthorized(() => {
      setUser(null);
    });
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setAuthError(null);
      try {
        const data = await apiRequest<{ user: AuthUser }>('/auth/login', {
          method: 'POST',
          body: { email, password },
          suppressUnauthorizedEvent: true,
        });
        setUser(data.user);
        return true;
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.errors[0]?.message || err.message
            : 'Unable to sign in. Please try again.';
        setAuthError(msg);
        return false;
      }
    },
    []
  );

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<boolean> => {
      setAuthError(null);
      try {
        const data = await apiRequest<{ user: AuthUser }>('/auth/register', {
          method: 'POST',
          body: { name, email, password },
          suppressUnauthorizedEvent: true,
        });
        setUser(data.user);
        return true;
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.errors[0]?.message || err.message
            : 'Unable to create account. Please try again.';
        setAuthError(msg);
        return false;
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest<null>('/auth/logout', {
        method: 'POST',
        suppressUnauthorizedEvent: true,
      });
    } catch {
      // Clear local session state even if network request fails
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthLoading,
      authError,
      clearAuthError,
      login,
      register,
      logout,
      refreshUser,
    }),
    [
      user,
      isAuthLoading,
      authError,
      clearAuthError,
      login,
      register,
      logout,
      refreshUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
