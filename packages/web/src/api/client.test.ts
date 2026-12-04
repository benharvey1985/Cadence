import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './client';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const expired = () => json({ data: null, error: { code: 'TOKEN_EXPIRED', message: 'Access token expired' } }, 401);

let dispatchEvent: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  });

  dispatchEvent = vi.fn();
  vi.stubGlobal('window', { dispatchEvent });

  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function authHeader(call: unknown[]): string | undefined {
  const init = call[1] as RequestInit;
  return (init?.headers as Record<string, string> | undefined)?.Authorization;
}

describe('api client token refresh', () => {
  it('refreshes once, retries with the new token, and stores the rotated pair', async () => {
    localStorage.setItem('accessToken', 'old-token');
    localStorage.setItem('refreshToken', 'refresh-1');

    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json({ data: { accessToken: 'new-token', refreshToken: 'refresh-2' } }))
      .mockResolvedValueOnce(json({ data: { ok: true } }));

    const res = await api.get<{ ok: boolean }>('/workouts');

    expect(res.data.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    expect(fetchMock.mock.calls[0][0]).toBe('/api/workouts');
    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer old-token');

    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/refresh');
    expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string))
      .toEqual({ refreshToken: 'refresh-1' });

    expect(fetchMock.mock.calls[2][0]).toBe('/api/workouts');
    expect(authHeader(fetchMock.mock.calls[2])).toBe('Bearer new-token');

    expect(localStorage.getItem('accessToken')).toBe('new-token');
    expect(localStorage.getItem('refreshToken')).toBe('refresh-2');
    expect(dispatchEvent).not.toHaveBeenCalled();
  });

  it('clears tokens and signals logout when the refresh fails', async () => {
    localStorage.setItem('accessToken', 'old-token');
    localStorage.setItem('refreshToken', 'refresh-1');

    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json({ data: null, error: { code: 'TOKEN_REUSE', message: 'Token reused' } }, 401));

    await expect(api.get('/workouts')).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });

    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect((dispatchEvent.mock.calls[0][0] as Event).type).toBe('auth:logout');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shares one refresh between concurrent 401s', async () => {
    localStorage.setItem('accessToken', 'old-token');
    localStorage.setItem('refreshToken', 'refresh-1');

    let releaseRefresh: (response: Response) => void = () => {};
    const refreshResponse = new Promise<Response>((resolve) => {
      releaseRefresh = resolve;
    });

    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/auth/refresh') return refreshResponse;
      if (localStorage.getItem('accessToken') === 'old-token') {
        return Promise.resolve(expired());
      }
      return Promise.resolve(json({ data: { ok: true } }));
    });

    const first = api.get<{ ok: boolean }>('/a');
    const second = api.get<{ ok: boolean }>('/b');

    // Let both 401s join the same in-flight refresh before it resolves.
    await new Promise((resolve) => setTimeout(resolve, 10));
    releaseRefresh(json({ data: { accessToken: 'new-token', refreshToken: 'refresh-2' } }));

    const results = await Promise.all([first, second]);

    expect(results.map((r) => r.data.ok)).toEqual([true, true]);
    const refreshCalls = fetchMock.mock.calls.filter((call) => call[0] === '/api/auth/refresh');
    expect(refreshCalls).toHaveLength(1);
  });
});
