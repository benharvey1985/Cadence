import { afterEach, describe, expect, it, vi } from 'vitest';

// getLogs reads LOG_DIR from the validated env at import and calls readFile on
// the joined path. Mock both so the test observes the chosen directory without
// needing write access to /var/log/cadence.
const { mockReadFile } = vi.hoisted(() => ({ mockReadFile: vi.fn() }));

vi.mock('../db', () => ({ db: { execute: vi.fn() }, pool: { totalCount: 0 } }));
vi.mock('node:fs/promises', () => ({
  readFile: mockReadFile,
  readdir: vi.fn(),
  stat: vi.fn(),
  rename: vi.fn(),
  unlink: vi.fn(),
}));

const originalLogDir = process.env.LOG_DIR;

afterEach(() => {
  if (originalLogDir === undefined) delete process.env.LOG_DIR;
  else process.env.LOG_DIR = originalLogDir;
  mockReadFile.mockReset();
  vi.resetModules();
});

async function loadService() {
  vi.resetModules();
  const { AdminService } = await import('../services/admin.service');
  return AdminService;
}

describe('AdminService.getLogs LOG_DIR contract', () => {
  it('defaults to the validated /var/log/cadence, not the working directory', async () => {
    delete process.env.LOG_DIR;
    mockReadFile.mockResolvedValue('');

    const AdminService = await loadService();
    await AdminService.getLogs();

    expect(mockReadFile).toHaveBeenCalledWith('/var/log/cadence/cadence.log', 'utf-8');
  });

  it('reads cadence.log from an overridden LOG_DIR', async () => {
    process.env.LOG_DIR = '/srv/cadence-logs';
    const entry = JSON.stringify({ level: 30, msg: 'viewer-marker' });
    mockReadFile.mockResolvedValue(`${entry}\n`);

    const AdminService = await loadService();
    const { lines } = await AdminService.getLogs();

    expect(mockReadFile).toHaveBeenCalledWith('/srv/cadence-logs/cadence.log', 'utf-8');
    expect(lines).toEqual([entry]);
  });

  it('returns no lines instead of throwing when cadence.log is unreadable', async () => {
    delete process.env.LOG_DIR;
    mockReadFile.mockRejectedValue(new Error('ENOENT'));

    const AdminService = await loadService();

    await expect(AdminService.getLogs()).resolves.toEqual({ lines: [] });
  });
});
