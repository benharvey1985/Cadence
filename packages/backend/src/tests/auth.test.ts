import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';
import type { Request, Response, NextFunction } from 'express';

// ---------------------------------------------------------------------------
// Mock AuthService — controller tests verify routing + response formatting
// Must use vi.hoisted() because vi.mock() factories are hoisted to the top
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Mock JWT for auth middleware tests
// ---------------------------------------------------------------------------
const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Test server setup
// ---------------------------------------------------------------------------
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
  return { status: res.status, headers: res.headers, body };
}

// ---------------------------------------------------------------------------
// Auth endpoint tests
// ---------------------------------------------------------------------------
describe('Auth Routes', () => {
  const validRegisterPayload = { email: 'test@example.com', password: 'password123' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // --- AUTH-01: Register success ---
  describe('POST /api/auth/register', () => {
    it('returns 201 with user data on successful registration', async () => {
      const authResult = {
        accessToken: 'mock-access',
        refreshToken: 'mock-refresh',
        user: { id: 'uuid-1', email: 'test@example.com', name: null },
      };
      mockRegister.mockResolvedValueOnce(authResult);

      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(validRegisterPayload),
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        data: { user: authResult.user },
        error: null,
      });
      expect(mockRegister).toHaveBeenCalledWith(validRegisterPayload);
    });

    // --- AUTH-01: Register duplicate email ---
    it('returns 409 when email already exists', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockRegister.mockRejectedValueOnce(
        new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists'),
      );

      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(validRegisterPayload),
      });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'EMAIL_EXISTS', message: 'A user with this email already exists' },
      });
    });

    // --- AUTH-01: Register invalid email ---
    it('returns 400 for invalid email format', async () => {
      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: 'not-an-email', password: 'password123' }),
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });

    // --- AUTH-01: Register short password ---
    it('returns 400 for short password', async () => {
      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: 'test@example.com', password: '1234567' }),
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });
  });

  // --- AUTH-02: Login ---
  describe('POST /api/auth/login', () => {
    it('returns 200 with user data on successful login', async () => {
      const authResult = {
        accessToken: 'mock-access',
        refreshToken: 'mock-refresh',
        user: { id: 'uuid-1', email: 'test@example.com', name: 'Runner' },
      };
      mockLogin.mockResolvedValueOnce(authResult);

      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'test@example.com', password: 'password123' }),
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { user: authResult.user }, error: null });
    });

    // --- AUTH-02: Login wrong password ---
    it('returns 401 for wrong credentials', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockLogin.mockRejectedValueOnce(
        new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
      );

      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'test@example.com', password: 'wrong' }),
      });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
    });

    // --- AUTH-02: Login non-existent user ---
    it('returns 401 for non-existent user (same message to prevent enumeration)', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockLogin.mockRejectedValueOnce(
        new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
      );

      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'nonexistent@example.com', password: 'password123' }),
      });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
    });
  });

  // --- AUTH-03: Logout ---
  describe('POST /api/auth/logout', () => {
    it('returns 200 when logout succeeds', async () => {
      mockLogout.mockResolvedValueOnce(undefined);

      const res = await api('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'valid-refresh-token' }),
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: { message: 'Logged out successfully' },
        error: null,
      });
    });

    it('returns 200 when refresh token is missing (optional with cookie)', async () => {
      const res = await api('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: { message: 'Logged out successfully' },
        error: null,
      });
    });
  });

  // --- AUTH-04: Refresh ---
  describe('POST /api/auth/refresh', () => {
    it('returns 200 with user data on successful refresh', async () => {
      const authResult = {
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
        user: { id: 'uuid-1', email: 'test@example.com', name: null },
      };
      mockRefresh.mockResolvedValueOnce(authResult);

      const res = await api('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'valid-refresh-token' }),
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { user: authResult.user }, error: null });
    });

    // --- AUTH-04: Refresh with revoked token ---
    it('returns 401 when refresh token is revoked', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockRefresh.mockRejectedValueOnce(
        new AppError(401, 'TOKEN_REUSE', 'Refresh token has been revoked'),
      );

      const res = await api('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'revoked-refresh-token' }),
      });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'TOKEN_REUSE', message: 'Refresh token has been revoked' },
      });
    });

    it('returns 400 when refresh token is missing', async () => {
      const res = await api('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });
  });
});

// ---------------------------------------------------------------------------
// Auth Middleware unit tests (tested directly, not through HTTP server)
// ---------------------------------------------------------------------------
interface AppErrorShape {
  statusCode: number;
  code: string;
  message: string;
  name: string;
}

describe('Auth Middleware', () => {
  it('throws AppError(401, UNAUTHORIZED) when no Bearer token is present', async () => {
    const { authenticate } = await import('../middleware/auth.middleware');

    const req = { headers: {} } as Request;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    try {
      await authenticate(req, res, next);
      expect.unreachable('Should have thrown');
    } catch (err) {
      const appErr = err as AppErrorShape;
      expect(appErr.name).toBe('AppError');
      expect(appErr.statusCode).toBe(401);
      expect(appErr.code).toBe('UNAUTHORIZED');
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('throws AppError(401, TOKEN_EXPIRED) when access token is invalid', async () => {
    const { authenticate } = await import('../middleware/auth.middleware');

    mockVerifyAccessToken.mockRejectedValueOnce(new Error('jwt expired'));

    const req = { headers: { authorization: 'Bearer invalid-token' } } as Request;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    try {
      await authenticate(req, res, next);
      expect.unreachable('Should have thrown');
    } catch (err) {
      const appErr = err as AppErrorShape;
      expect(appErr.name).toBe('AppError');
      expect(appErr.statusCode).toBe(401);
      expect(appErr.code).toBe('TOKEN_EXPIRED');
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('sets req.user and calls next() when access token is valid', async () => {
    const { authenticate } = await import('../middleware/auth.middleware');

    mockVerifyAccessToken.mockResolvedValueOnce({
      sub: 'user-1',
      email: 'test@example.com',
      name: null,
      isAdmin: false,
    });

    const req = { headers: { authorization: 'Bearer valid-token' } } as Request;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    await authenticate(req, res, next);

    expect(req.user).toEqual({ id: 'user-1', email: 'test@example.com', name: null, isAdmin: false });
    expect(next).toHaveBeenCalled();
  });
});
