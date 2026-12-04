import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';
import { refreshCookieOptions } from '../lib/cookies';

// Mirror auth.test.ts: these are controller/HTTP tests with the service mocked.
const { mockRegister, mockLogin, mockRefresh, mockLogout } = vi.hoisted(() => ({
  mockRegister: vi.fn<(data: any) => any>(),
  mockLogin: vi.fn<(data: any) => any>(),
  mockRefresh: vi.fn<(data: any) => any>(),
  mockLogout: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/auth.service', () => ({
  AuthService: {
    register: mockRegister,
    login: mockLogin,
    refresh: mockRefresh,
    logout: mockLogout,
  },
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: vi.fn(),
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

let server: Server;
let port: number;

const baseUrl = (): string => `http://localhost:${port}`;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      port = (server.address() as AddressInfo).port;
      resolve();
    });
  });
});

afterAll(() => {
  server?.close();
});

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, setCookie: res.headers.getSetCookie(), body };
}

const tokenPair = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  user: { id: 'uuid-1', email: 'test@example.com', name: 'Runner' },
};

const refreshCookie = (setCookie: string[]): string | undefined =>
  setCookie.find((entry) => entry.startsWith('cadence_refresh='));

describe('Refresh cookie', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('login and register', () => {
    it('sets the httpOnly refresh cookie on login', async () => {
      mockLogin.mockResolvedValueOnce(tokenPair);

      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'test@example.com', password: 'password123' }),
      });

      expect(res.status).toBe(200);
      // Mobile still gets the full pair in the body.
      expect(res.body).toEqual({ data: tokenPair, error: null });
      const cookie = refreshCookie(res.setCookie);
      expect(cookie).toBeDefined();
      expect(cookie).toContain('cadence_refresh=refresh-token');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Path=/api/auth');
      expect(cookie).toContain('Max-Age=604800');
    });

    it('sets the refresh cookie on register', async () => {
      mockRegister.mockResolvedValueOnce(tokenPair);

      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: 'test@example.com', password: 'password123' }),
      });

      expect(res.status).toBe(201);
      expect(refreshCookie(res.setCookie)).toContain('cadence_refresh=refresh-token');
    });
  });

  describe('refresh', () => {
    it('rotates the cookie and returns the pair when the token is in the body', async () => {
      const rotated = { ...tokenPair, accessToken: 'new-access', refreshToken: 'new-refresh' };
      mockRefresh.mockResolvedValueOnce(rotated);

      const res = await api('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'body-refresh-token' }),
      });

      expect(res.status).toBe(200);
      expect(mockRefresh).toHaveBeenCalledWith('body-refresh-token');
      expect(res.body).toEqual({ data: rotated, error: null });
      expect(refreshCookie(res.setCookie)).toContain('cadence_refresh=new-refresh');
    });

    it('returns only an access token and user when the token came from the cookie', async () => {
      const rotated = { ...tokenPair, accessToken: 'new-access', refreshToken: 'new-refresh' };
      mockRefresh.mockResolvedValueOnce(rotated);

      const res = await api('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: { Cookie: 'cadence_refresh=cookie-refresh-token' },
      });

      expect(res.status).toBe(200);
      expect(mockRefresh).toHaveBeenCalledWith('cookie-refresh-token');
      expect(res.body).toEqual({
        data: { accessToken: 'new-access', user: tokenPair.user },
        error: null,
      });
      expect(res.body.data).not.toHaveProperty('refreshToken');
      expect(refreshCookie(res.setCookie)).toContain('cadence_refresh=new-refresh');
    });

    it('returns 401 and no cookie when neither body nor cookie supplies a token', async () => {
      const res = await api('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ data: null, error: { code: 'INVALID_REFRESH_TOKEN' } });
      expect(mockRefresh).not.toHaveBeenCalled();
      expect(res.setCookie).toHaveLength(0);
    });
  });

  describe('cookie options', () => {
    it('is not secure outside production', () => {
      expect(process.env.NODE_ENV).toBe('test');
      expect(refreshCookieOptions()).toEqual({
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        path: '/api/auth',
        maxAge: 604800000,
      });
    });
  });
});
