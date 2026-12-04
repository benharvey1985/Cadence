import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setAccessToken } from '../api/client';

export interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  isAdmin: boolean;
}

interface AuthResponse {
  accessToken: string;
  user: CurrentUser;
}

interface AuthContextValue {
  user: CurrentUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { email: string; password: string; name?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // SEC-01: boot from the httpOnly refresh cookie. A rejected call means the
  // visitor has no session — signed out, not an error worth surfacing.
  useEffect(() => {
    api.post<{ accessToken: string; user: CurrentUser }>('/auth/refresh', {})
      .then((res) => {
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
      })
      .catch(() => {
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => setIsLoading(false));
  }, []);

  // The API client clears the in-memory token and fires this when a refresh fails.
  useEffect(() => {
    const onLogout = () => {
      setAccessToken(null);
      setUser(null);
    };

    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post<AuthResponse>('/auth/login', { email, password });

    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const register = async (input: { email: string; password: string; name?: string }) => {
    const res = await api.post<AuthResponse>('/auth/register', input);

    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
  };

  const logout = async () => {
    try {
      // The refresh cookie is the credential; there is no token to send in the body.
      await api.post('/auth/logout', {});
    } catch {
      // Best-effort — clear the in-memory session regardless
    }
    setAccessToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
