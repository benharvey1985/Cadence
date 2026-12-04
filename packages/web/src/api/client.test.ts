import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setAccessToken } from './client';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const expired = () => json({ data: null, error: { code: 'TOKEN_EXPIRED', message: 'Access token expired' } }, 401);

let dispatchEvent: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
let storageMock: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn>; removeItem: ReturnType<typeof vi.fn> };

beforeEach(() => {
  setAccessToken(null);

  storageMock = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
  vi.stubGlobal('localStorage', storageMock);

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

function expectNoStorage() {
  expect(storageMock.getItem).not.toHaveBeenCalled();
  expect(storageMock.setItem).not.toHaveBeenCalled();
  expect(storageMock.removeItem).not.toHaveBeenCalled();
}

describe('api client token refresh', () => {
  it('refreshes once with an empty cookie-mode body, retries with the new token, and stores nothing', async () => {
    setAccessToken('old-token');

    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json({ data: { accessToken: 'new-token', user: { id: 'user-1' } } }))
      .mockResolvedValueOnce(json({ data: { ok: true } }));

    const res = await api.get<{ ok: boolean }>('/workouts');

    expect(res.data.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    expect(fetchMock.mock.calls[0][0]).toBe('/api/workouts');
    expect(authHeader(fetchMock.mock.calls[0])).toBe('Bearer old-token');

    const refreshCall = fetchMock.mock.calls[1];
    expect(refreshCall[0]).toBe('/api/auth/refresh');
    const refreshInit = refreshCall[1] as RequestInit;
    expect(JSON.parse(refreshInit.body as string)).toEqual({});
    expect(refreshInit.credentials).toBe('include');

    expect(fetchMock.mock.calls[2][0]).toBe('/api/workouts');
    expect(authHeader(fetchMock.mock.calls[2])).toBe('Bearer new-token');

    expect(dispatchEvent).not.toHaveBeenCalled();
    expectNoStorage();
  });

  it('clears the in-memory token and signals logout when the refresh fails', async () => {
    setAccessToken('old-token');

    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json({ data: null, error: { code: 'TOKEN_REUSE', message: 'Token reused' } }, 401))
      .mockResolvedValueOnce(json({ data: { ok: true } }));

    await expect(api.get('/workouts')).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });

    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect((dispatchEvent.mock.calls[0][0] as Event).type).toBe('auth:logout');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // The cleared token is not reattached to the next request.
    await api.get('/after');
    expect(authHeader(fetchMock.mock.calls[2])).toBeUndefined();
    expectNoStorage();
  });

  it('shares one refresh between concurrent 401s', async () => {
    setAccessToken('old-token');

    let releaseRefresh: (response: Response) => void = () => {};
    const refreshResponse = new Promise<Response>((resolve) => {
      releaseRefresh = resolve;
    });

    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/refresh') return refreshResponse;
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (auth === 'Bearer old-token') return Promise.resolve(expired());
      return Promise.resolve(json({ data: { ok: true } }));
    });

    const first = api.get<{ ok: boolean }>('/a');
    const second = api.get<{ ok: boolean }>('/b');

    // Let both 401s join the same in-flight refresh before it resolves.
    await new Promise((resolve) => setTimeout(resolve, 10));
    releaseRefresh(json({ data: { accessToken: 'new-token', user: { id: 'user-1' } } }));

    const results = await Promise.all([first, second]);

    expect(results.map((r) => r.data.ok)).toEqual([true, true]);
    const refreshCalls = fetchMock.mock.calls.filter((call) => call[0] === '/api/auth/refresh');
    expect(refreshCalls).toHaveLength(1);
    expectNoStorage();
  });
});
