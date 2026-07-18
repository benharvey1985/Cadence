import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api/client';

export interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  isAdmin: boolean;
}

export interface AuthError {
  code: string;
  message: string;
}

interface AuthContextValue {
  user: CurrentUser | null;
  isLoading: boolean;
  authError: AuthError | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

let mePromise: Promise<void> | null = null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<AuthError | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    if (!mePromise) {
      mePromise = api.get<{ id: string; email: string; name: string | null; isAdmin: boolean }>('/auth/me')
        .then((res) => {
          if (mountedRef.current) setUser(res.data);
        })
        .catch((err: unknown) => {
          if (!mountedRef.current) return;
          const code = err && typeof err === 'object' && 'code' in err ? (err as { code: string }).code : 'UNKNOWN';
          if (code !== 'UNAUTHORIZED' && code !== 'TOKEN_EXPIRED') {
            setAuthError({
              code,
              message: err && typeof err === 'object' && 'message' in err ? (err as { message: string }).message : 'Failed to connect to server',
            });
          }
        })
        .finally(() => {
          if (mountedRef.current) setIsLoading(false);
          mePromise = null;
        });
    }
    return () => { mountedRef.current = false; };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ user: CurrentUser }>('/auth/login', { email, password });
    setUser(res.data.user);
  };

  const register = async (email: string, password: string, name?: string) => {
    const res = await api.post<{ user: CurrentUser }>('/auth/register', { email, password, name });
    setUser(res.data.user);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout', {});
      setUser(null);
    } catch {
      // If logout API fails, keep user — httpOnly cookies are still valid
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, authError, isAuthenticated: !!user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
