import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock all admin services
// ---------------------------------------------------------------------------
const {
  mockListUsers, mockToggleActive, mockDeleteUser,
  mockGetHealth, mockCreateBackup, mockListBackups, mockGetLogs,
} = vi.hoisted(() => ({
  mockListUsers: vi.fn<(data: any) => any>(),
  mockToggleActive: vi.fn<(data: any) => any>(),
  mockDeleteUser: vi.fn<(data: any) => any>(),
  mockGetHealth: vi.fn<(data: any) => any>(),
  mockCreateBackup: vi.fn<(data: any) => any>(),
  mockListBackups: vi.fn<(data: any) => any>(),
  mockGetLogs: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/user.service', () => ({
  UserService: {
    list: mockListUsers,
    toggleActive: mockToggleActive,
    delete: mockDeleteUser,
  },
}));

vi.mock('../services/admin.service', () => ({
  AdminService: {
    getHealth: mockGetHealth,
    createBackup: mockCreateBackup,
    listBackups: mockListBackups,
    getLogs: mockGetLogs,
  },
}));

// ---------------------------------------------------------------------------
// Mock JWT (for authenticate middleware)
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
  return { status: res.status, body };
}

const adminAuthHeader = {
  'Content-Type': 'application/json',
  Authorization: 'Bearer admin-token',
};

const nonAdminAuthHeader = {
  'Content-Type': 'application/json',
  Authorization: 'Bearer user-token',
};

// ---------------------------------------------------------------------------
// Shared mock data
// ---------------------------------------------------------------------------
const mockUser = {
  id: 'user-1',
  email: 'runner1@test.com',
  name: 'Runner One',
  isAdmin: false,
  isActive: true,
  createdAt: '2026-07-18T00:00:00.000Z',
};

const mockUserList = {
  users: [mockUser],
  total: 1,
  page: 1,
  limit: 50,
};

const mockHealthData = {
  dbStatus: 'connected',
  memory: { heapUsed: 42, heapTotal: 64, rss: 128 },
  uptime: 3600,
  uptimeHuman: '1h',
  version: '0.1.0-dev',
  poolTotalCount: 5,
  timestamp: '2026-07-18T00:00:00.000Z',
};

const mockBackupList = [
  { filename: 'cadence-backup-2026-07-18.sql', sizeBytes: 1024000, createdAt: '2026-07-18T00:00:00.000Z' },
];

const mockLogs = {
  lines: ['{"level":"error","msg":"test error"}', '{"level":"info","msg":"test info"}'],
};

// ---------------------------------------------------------------------------
// Admin User Management Routes Tests
// ---------------------------------------------------------------------------
describe('Admin User Management Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Auth guard — non-admin gets 403', () => {
    beforeEach(() => {
      mockVerifyAccessToken.mockResolvedValue({ sub: 'user-2', email: 'user@test.com', isAdmin: false });
    });

    it('returns 403 for GET /api/admin/users', async () => {
      const res = await api('/api/admin/users', { headers: nonAdminAuthHeader });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ data: null, error: { code: 'FORBIDDEN' } });
    });

    it('returns 403 for PUT /api/admin/users/:id/toggle-active', async () => {
      const res = await api('/api/admin/users/user-1/toggle-active', {
        method: 'PUT',
        headers: nonAdminAuthHeader,
      });
      expect(res.status).toBe(403);
    });

    it('returns 403 for DELETE /api/admin/users/:id', async () => {
      const res = await api('/api/admin/users/user-1', {
        method: 'DELETE',
        headers: nonAdminAuthHeader,
      });
      expect(res.status).toBe(403);
    });

    it('returns 401 without auth token', async () => {
      const res = await api('/api/admin/users');
      expect(res.status).toBe(401);
    });
  });

  describe('Admin can manage users', () => {
    beforeEach(() => {
      mockVerifyAccessToken.mockResolvedValue({ sub: 'admin-1', email: 'admin@test.com', isAdmin: true });
    });

    describe('GET /api/admin/users', () => {
      it('lists users with pagination', async () => {
        mockListUsers.mockResolvedValueOnce(mockUserList);

        const res = await api('/api/admin/users', { headers: adminAuthHeader });

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].email).toBe('runner1@test.com');
        expect(res.body.meta).toEqual({ total: 1, page: 1, limit: 50 });
        expect(res.body.error).toBeNull();
      });

      it('passes query params to service', async () => {
        mockListUsers.mockResolvedValueOnce(mockUserList);

        await api('/api/admin/users?status=active&search=runner&page=2&limit=10', {
          headers: adminAuthHeader,
        });

        expect(mockListUsers).toHaveBeenCalledWith({
          status: 'active',
          search: 'runner',
          page: 2,
          limit: 10,
        });
      });
    });

    describe('PUT /api/admin/users/:id/toggle-active', () => {
      it('toggles user active status', async () => {
        const disabledUser = { ...mockUser, isActive: false };
        mockToggleActive.mockResolvedValueOnce(disabledUser);

        const res = await api('/api/admin/users/user-2/toggle-active', {
          method: 'PUT',
          headers: adminAuthHeader,
        });

        expect(res.status).toBe(200);
        expect(res.body.data.isActive).toBe(false);
        expect(mockToggleActive).toHaveBeenCalledWith('user-2', 'admin-1');
      });
    });

    describe('DELETE /api/admin/users/:id', () => {
      it('deletes a user', async () => {
        mockDeleteUser.mockResolvedValueOnce({ message: 'User deleted successfully' });

        const res = await api('/api/admin/users/user-2', {
          method: 'DELETE',
          headers: adminAuthHeader,
        });

        expect(res.status).toBe(200);
        expect(res.body.data.message).toBe('User deleted successfully');
        expect(mockDeleteUser).toHaveBeenCalledWith('user-2', 'admin-1');
      });
    });

    describe('Self-modification guard', () => {
      it('service throws when admin tries to disable self', async () => {
        const { AppError } = await import('../middleware/error.middleware');
        mockToggleActive.mockRejectedValueOnce(
          new AppError(400, 'CANNOT_MODIFY_SELF', 'You cannot disable your own account'),
        );

        const res = await api('/api/admin/users/admin-1/toggle-active', {
          method: 'PUT',
          headers: adminAuthHeader,
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('CANNOT_MODIFY_SELF');
      });

      it('service throws when admin tries to delete self', async () => {
        const { AppError } = await import('../middleware/error.middleware');
        mockDeleteUser.mockRejectedValueOnce(
          new AppError(400, 'CANNOT_MODIFY_SELF', 'You cannot delete your own account'),
        );

        const res = await api('/api/admin/users/admin-1', {
          method: 'DELETE',
          headers: adminAuthHeader,
        });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('CANNOT_MODIFY_SELF');
      });
    });
  });
});

// ---------------------------------------------------------------------------
// Admin Health/Backup/Log Routes Tests
// ---------------------------------------------------------------------------
describe('Admin Health, Backup, and Log Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Auth guard — non-admin gets 403', () => {
    beforeEach(() => {
      mockVerifyAccessToken.mockResolvedValue({ sub: 'user-2', email: 'user@test.com', isAdmin: false });
    });

    it('returns 403 for GET /api/admin/health', async () => {
      const res = await api('/api/admin/health', { headers: nonAdminAuthHeader });
      expect(res.status).toBe(403);
    });

    it('returns 403 for POST /api/admin/backup', async () => {
      const res = await api('/api/admin/backup', {
        method: 'POST',
        headers: nonAdminAuthHeader,
      });
      expect(res.status).toBe(403);
    });

    it('returns 403 for GET /api/admin/backups', async () => {
      const res = await api('/api/admin/backups', { headers: nonAdminAuthHeader });
      expect(res.status).toBe(403);
    });

    it('returns 403 for GET /api/admin/logs', async () => {
      const res = await api('/api/admin/logs', { headers: nonAdminAuthHeader });
      expect(res.status).toBe(403);
    });
  });

  describe('Health endpoint', () => {
    beforeEach(() => {
      mockVerifyAccessToken.mockResolvedValue({ sub: 'admin-1', email: 'admin@test.com', isAdmin: true });
      mockGetHealth.mockResolvedValue(mockHealthData);
    });

    it('returns health data with required fields', async () => {
      const res = await api('/api/admin/health', { headers: adminAuthHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.dbStatus).toBe('connected');
      expect(res.body.data.memory).toBeDefined();
      expect(res.body.data.memory.heapUsed).toBeTypeOf('number');
      expect(res.body.data.uptime).toBeTypeOf('number');
      expect(res.body.data.uptimeHuman).toBeTypeOf('string');
      expect(res.body.data.version).toBeTypeOf('string');
      expect(res.body.data.poolTotalCount).toBeTypeOf('number');
      expect(res.body.data.timestamp).toBeTypeOf('string');
      expect(res.body.error).toBeNull();
    });
  });

  describe('Backup endpoints', () => {
    beforeEach(() => {
      mockVerifyAccessToken.mockResolvedValue({ sub: 'admin-1', email: 'admin@test.com', isAdmin: true });
    });

    describe('POST /api/admin/backup', () => {
      it('triggers a backup and returns job ID', async () => {
        mockCreateBackup.mockResolvedValueOnce({ jobId: 'job-uuid-1' });

        const res = await api('/api/admin/backup', {
          method: 'POST',
          headers: adminAuthHeader,
        });

        expect(res.status).toBe(200);
        expect(res.body.data.jobId).toBe('job-uuid-1');
        expect(res.body.error).toBeNull();
      });
    });

    describe('GET /api/admin/backups', () => {
      it('lists backup files', async () => {
        mockListBackups.mockResolvedValueOnce(mockBackupList);

        const res = await api('/api/admin/backups', { headers: adminAuthHeader });

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].filename).toContain('cadence-backup');
        expect(res.body.data[0].sizeBytes).toBeTypeOf('number');
        expect(res.body.error).toBeNull();
      });

      it('returns empty array when no backups', async () => {
        mockListBackups.mockResolvedValueOnce([]);

        const res = await api('/api/admin/backups', { headers: adminAuthHeader });

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
      });
    });
  });

  describe('Logs endpoint', () => {
    beforeEach(() => {
      mockVerifyAccessToken.mockResolvedValue({ sub: 'admin-1', email: 'admin@test.com', isAdmin: true });
    });

    it('returns log lines filtered by level', async () => {
      mockGetLogs.mockResolvedValueOnce(mockLogs);

      const res = await api('/api/admin/logs?level=error&limit=10', { headers: adminAuthHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.lines).toHaveLength(2);
      expect(res.body.data.lines[0]).toContain('error');
      expect(res.body.error).toBeNull();
    });

    it('passes query params to service', async () => {
      mockGetLogs.mockResolvedValueOnce({ lines: [] });

      await api('/api/admin/logs?level=error&limit=10', { headers: adminAuthHeader });

      expect(mockGetLogs).toHaveBeenCalledWith('error', 10);
    });
  });
});
