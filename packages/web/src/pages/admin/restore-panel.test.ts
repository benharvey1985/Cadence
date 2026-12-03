import { describe, expect, it } from 'vitest';
import {
  formatSize,
  maintenanceNotice,
  prepareErrorNotice,
  preparedView,
  type PrepareRestoreResponse,
} from './restore-panel';

const payload: PrepareRestoreResponse = {
  command: './scripts/restore.sh "cadence 2026-12-03.sql"',
  filename: 'cadence 2026-12-03.sql',
  backup: { sizeBytes: 2048, createdAt: '2026-12-03T10:00:00.000Z' },
  mode: 'maintenance',
};

describe('preparedView', () => {
  it('renders and copies the server command byte-for-byte', () => {
    const view = preparedView(payload);
    expect(view.command).toBe(payload.command);
    expect(view.copyText).toBe(payload.command);
    expect(view.filename).toBe(payload.filename);
  });

  it('passes a sentinel command through unchanged', () => {
    const view = preparedView({ ...payload, command: 'SENTINEL-NOT-A-COMMAND' });
    expect(view.command).toBe('SENTINEL-NOT-A-COMMAND');
    expect(view.copyText).toBe('SENTINEL-NOT-A-COMMAND');
  });

  it('summarises the backup size', () => {
    expect(preparedView(payload).meta).toContain('2.0 KB');
  });

  it('notice names the filename and the restart that clears maintenance', () => {
    const notice = preparedView(payload).notice;
    expect(notice).toContain(payload.filename);
    expect(notice).toContain('restart');
    expect(notice).toContain('503');
  });
});

describe('formatSize', () => {
  it('scales bytes, KB and MB', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('maintenanceNotice', () => {
  it('requires typing the exact filename', () => {
    expect(maintenanceNotice('cadence.sql')).toContain('type cadence.sql exactly');
  });
});

describe('prepareErrorNotice', () => {
  it('maps MAINTENANCE to the maintenance banner with the restart path', () => {
    const notice = prepareErrorNotice('MAINTENANCE', 'Maintenance in progress');
    expect(notice.kind).toBe('maintenance');
    expect(notice.text).toContain('restart');
  });

  it('keeps every other API message verbatim', () => {
    const notice = prepareErrorNotice('RESTORE_NOT_FOUND', 'Backup not found');
    expect(notice.kind).toBe('error');
    expect(notice.text).toBe('Backup not found');
  });
});
