import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

const { mockSpawn, mockRename, mockUnlink, mockCreateWriteStream } = vi.hoisted(() => ({
  mockSpawn: vi.fn(),
  mockRename: vi.fn(),
  mockUnlink: vi.fn(),
  mockCreateWriteStream: vi.fn(() => new PassThrough()),
}));

vi.mock('node:child_process', () => ({ spawn: mockSpawn }));
vi.mock('node:fs', () => ({ createWriteStream: mockCreateWriteStream }));
vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  stat: vi.fn(),
  readFile: vi.fn(),
  rename: mockRename,
  unlink: mockUnlink,
}));
vi.mock('../db', () => ({ db: { execute: vi.fn() }, pool: { totalCount: 0 } }));

import { AdminService } from '../services/admin.service';

function fakeChild() {
  return Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  });
}

describe('AdminService.createBackup', () => {
  beforeEach(() => {
    mockSpawn.mockReset();
    mockRename.mockReset();
    mockUnlink.mockReset();
    mockUnlink.mockResolvedValue(undefined as never);
    mockRename.mockResolvedValue(undefined as never);
  });

  it('renames the temp dump into place only after pg_dump exits 0', async () => {
    const child = fakeChild();
    mockSpawn.mockReturnValue(child);

    const promise = AdminService.createBackup();
    child.stdout.end('dump');
    child.emit('close', 0, null);

    const result = await promise;

    expect(mockSpawn).toHaveBeenCalledWith(
      'pg_dump',
      ['--no-password', expect.stringContaining('postgres://')],
      expect.objectContaining({ timeout: 300_000 }),
    );
    expect(mockRename).toHaveBeenCalledWith(
      expect.stringMatching(/cadence-backup-.*\.sql\.tmp$/),
      expect.stringMatching(/cadence-backup-.*\.sql$/),
    );
    expect(mockUnlink).not.toHaveBeenCalled();
    expect(result.jobId).toBeTypeOf('string');
    expect(result.filename).toMatch(/^cadence-backup-.*\.sql$/);
  });

  it('deletes the temp dump and surfaces stderr when pg_dump fails', async () => {
    const child = fakeChild();
    mockSpawn.mockReturnValue(child);

    const promise = AdminService.createBackup();
    child.stderr.emit('data', 'pg_dump: error: connection refused');
    child.stdout.end('');
    child.emit('close', 1, null);

    await expect(promise).rejects.toMatchObject({
      statusCode: 500,
      code: 'BACKUP_FAILED',
      message: expect.stringContaining('connection refused'),
    });
    expect(mockUnlink).toHaveBeenCalledWith(expect.stringMatching(/cadence-backup-.*\.sql\.tmp$/));
    expect(mockRename).not.toHaveBeenCalled();
  });
});
