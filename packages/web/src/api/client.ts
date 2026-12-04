const API_BASE = '/api';

interface ApiResponse<T> {
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
  meta?: Record<string, unknown>;
}

let refreshPromise: Promise<boolean> | null = null;

function getToken(): string | null {
  return localStorage.getItem('accessToken');
}

function clearTokens() {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
}

async function refreshSession(): Promise<boolean> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) return false;

  try {
    // Bare fetch: going through request() would recurse on the 401 that started this.
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) throw new Error('Refresh failed');

    const body = await res.json() as { data?: { accessToken?: string; refreshToken?: string } };
    const accessToken = body?.data?.accessToken;
    const rotatedRefreshToken = body?.data?.refreshToken;
    if (!accessToken || !rotatedRefreshToken) throw new Error('Malformed refresh response');

    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('refreshToken', rotatedRefreshToken);
    return true;
  } catch {
    clearTokens();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth:logout'));
    }
    return false;
  }
}

/**
 * Single-flight: the server revokes the presented refresh token, so a second
 * concurrent rotation would revoke the whole token family.
 */
function refreshOnce(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = refreshSession().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function request<T>(path: string, options?: RequestInit, retried = false): Promise<ApiResponse<T>> {
  const token = getToken();
  let res: Response;

  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options?.headers,
      },
    });
  } catch {
    throw {
      code: 'NETWORK_ERROR',
      message: 'Unable to reach Cadence. Check that the backend server is running.',
    };
  }

  const responseText = await res.text();
  let body: ApiResponse<T> | null = null;

  if (responseText.trim()) {
    try {
      body = JSON.parse(responseText) as ApiResponse<T>;
    } catch {
      throw {
        code: 'INVALID_JSON_RESPONSE',
        message: `Cadence returned an unreadable response (HTTP ${res.status}). Try again.`,
        status: res.status,
      };
    }
  }

  if (!res.ok) {
    if (
      res.status === 401
      && body?.error?.code === 'TOKEN_EXPIRED'
      && !retried
      && await refreshOnce()
    ) {
      // Re-reads the rotated access token at the top of request().
      return request<T>(path, options, true);
    }

    throw {
      ...(body?.error ?? {
        code: 'HTTP_ERROR',
        message: body
          ? `Request failed (HTTP ${res.status}).`
          : `Cadence returned an empty response (HTTP ${res.status}). Check that the backend server is running.`,
      }),
      status: res.status,
    };
  }

  if (!body) {
    throw {
      code: 'EMPTY_RESPONSE',
      message: 'Cadence returned an empty response. Try again.',
    };
  }

  return body;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data: unknown, options?: RequestInit) => request<T>(path, {
    ...options,
    method: 'POST',
    body: JSON.stringify(data),
  }),
  put: <T>(path: string, data: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(data) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
