const API_BASE = '/api';

interface ApiResponse<T> {
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
  meta?: Record<string, unknown>;
}

function getToken(): string | null {
  return localStorage.getItem('accessToken');
}

async function request<T>(path: string, options?: RequestInit): Promise<ApiResponse<T>> {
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
