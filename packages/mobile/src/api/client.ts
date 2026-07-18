import * as SecureStore from 'expo-secure-store';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api';

const TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';

// Online/offline state — monitored by screens and sync
let _isOnline = true;
const _onlineListeners = new Set<(online: boolean) => void>();

export function getIsOnline(): boolean {
  return _isOnline;
}

export function setIsOnline(online: boolean): void {
  if (_isOnline !== online) {
    _isOnline = online;
    _onlineListeners.forEach((fn) => fn(online));
  }
}

export function onOnlineChange(fn: (online: boolean) => void): () => void {
  _onlineListeners.add(fn);
  return () => void _onlineListeners.delete(fn);
}

interface ApiResponse<T> {
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
  meta?: Record<string, unknown>;
}

async function getToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function getRefreshToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

async function attemptTokenRefresh(): Promise<boolean> {
  // Deduplicate concurrent refresh calls
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const refreshToken = await getRefreshToken();
      if (!refreshToken) return false;

      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'mobile' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) return false;

      const body: ApiResponse<{ user: unknown; accessToken: string; refreshToken: string }> = await res.json();

      if (body.data?.accessToken && body.data?.refreshToken) {
        await SecureStore.setItemAsync(TOKEN_KEY, body.data.accessToken);
        await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, body.data.refreshToken);
        return true;
      }

      return false;
    } catch {
      return false;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function getBaseHeaders(token: string | null): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-Client-Type': 'mobile',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function request<T>(
  path: string,
  options?: RequestInit & { skipAuth?: boolean },
): Promise<ApiResponse<T>> {
  const token = options?.skipAuth ? null : await getToken();

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...getBaseHeaders(token),
      ...(options?.headers as Record<string, string>),
    },
  });

  // Auto-refresh on 401
  if (res.status === 401 && !options?.skipAuth) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      // Retry with new token
      const newToken = await getToken();
      const retryRes = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          ...getBaseHeaders(newToken),
          ...(options?.headers as Record<string, string>),
        },
      });

      if (!retryRes.ok) {
        const retryBody = await retryRes.json().catch(() => ({ error: { code: 'UNKNOWN', message: 'Request failed' } }));
        throw retryBody.error || { code: 'UNKNOWN', message: 'Request failed' };
      }

      return retryRes.json();
    }

    // Refresh failed — caller handles re-auth
    throw { code: 'UNAUTHORIZED', message: 'Session expired. Please log in again.' };
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: { code: 'UNKNOWN', message: 'Request failed' } }));
    throw body.error || { code: 'UNKNOWN', message: 'Request failed' };
  }

  return res.json();
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'POST', body: data ? JSON.stringify(data) : undefined }),
  put: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PUT', body: data ? JSON.stringify(data) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

// Export token keys for direct SecureStore access if needed
export { TOKEN_KEY, REFRESH_TOKEN_KEY, getToken, getRefreshToken };
