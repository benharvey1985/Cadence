const API_BASE = '/api';

interface ApiResponse<T> {
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
  meta?: Record<string, unknown>;
}

// SEC-01: the access token lives only here. The refresh token is an httpOnly
// cookie the browser sends to /api/auth, so no script can read or persist either.
let accessToken: string | null = null;

export interface RefreshResult {
  accessToken: string;
  user: { id: string; email: string; name: string | null; isAdmin: boolean };
}

let refreshPromise: Promise<RefreshResult | null> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

function getToken(): string | null {
  return accessToken;
}

async function refreshSession(): Promise<RefreshResult | null> {
  try {
    // Bare fetch: going through request() would recurse on the 401 that started this.
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) throw new Error('Refresh failed');

    const body = await res.json() as { data?: RefreshResult };
    const data = body?.data;
    if (!data?.accessToken) throw new Error('Malformed refresh response');

    accessToken = data.accessToken;
    return data;
  } catch {
    accessToken = null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth:logout'));
    }
    return null;
  }
}

/**
 * Single-flight: the server revokes the presented refresh token, so a second
 * concurrent rotation would revoke the whole token family.
 */
export function refreshSessionOnce(): Promise<RefreshResult | null> {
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
      && await refreshSessionOnce()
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
