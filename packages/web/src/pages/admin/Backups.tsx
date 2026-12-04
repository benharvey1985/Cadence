import { useEffect, useState, useCallback } from 'react';
import { api } from '../../api/client';
import {
  formatSize,
  prepareErrorNotice,
  preparedView,
  type PrepareErrorNotice,
  type PrepareRestoreResponse,
} from './restore-panel';

interface BackupFile {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

const containerStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  overflow: 'hidden',
};

const headerStyle: React.CSSProperties = {
  padding: '16px 20px',
  borderBottom: '1px solid var(--color-gray-200)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const titleStyle: React.CSSProperties = {
  fontSize: '18px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 20px',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--color-gray-400)',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  borderBottom: '1px solid var(--color-gray-200)',
  background: 'var(--color-gray-50)',
};

const tdStyle: React.CSSProperties = {
  padding: '12px 20px',
  fontSize: '14px',
  color: 'var(--color-gray-700)',
  borderBottom: '1px solid var(--color-gray-100)',
};

const emptyStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '40px',
  color: 'var(--color-gray-400)',
  fontSize: '14px',
};

const loadingStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '64px',
  color: 'var(--color-gray-600)',
  fontSize: '18px',
};

const btnBase: React.CSSProperties = {
  padding: '8px 16px',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  fontWeight: 600,
  cursor: 'pointer',
};

const createBtn: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
};

const createBtnDisabled: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-gray-300)',
  color: 'var(--color-gray-500)',
  cursor: 'not-allowed',
};

const secondaryBtn: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-gray-100)',
  color: 'var(--color-gray-700)',
};

const panelStyle: React.CSSProperties = {
  margin: '16px 20px',
  padding: '16px',
  border: '1px solid var(--color-gray-200)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--color-gray-50)',
};

const panelHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  marginBottom: '12px',
};

const panelTitleStyle: React.CSSProperties = {
  fontSize: '15px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const commandStyle: React.CSSProperties = {
  margin: 0,
  padding: '10px 12px',
  background: 'var(--color-gray-900)',
  color: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  fontSize: '13px',
  overflowX: 'auto',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
};

const panelMetaStyle: React.CSSProperties = {
  marginTop: '8px',
  fontSize: '13px',
  color: 'var(--color-gray-500)',
};

const noticeStyle: React.CSSProperties = {
  marginTop: '12px',
  padding: '10px 12px',
  background: '#fffbeb',
  color: '#92400e',
  borderRadius: 'var(--radius-md)',
  fontSize: '13px',
};

const errorBannerStyle: React.CSSProperties = {
  padding: '12px 20px',
  background: '#fef2f2',
  color: '#991b1b',
  fontSize: '14px',
};

const maintenanceBannerStyle: React.CSSProperties = {
  padding: '12px 20px',
  background: '#fffbeb',
  color: '#92400e',
  fontSize: '14px',
};

export default function AdminBackups() {
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<PrepareRestoreResponse | null>(null);
  const [prepareError, setPrepareError] = useState<PrepareErrorNotice | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchBackups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<BackupFile[]>('/admin/backups');
      setBackups(response.data);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to load backups';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBackups();
  }, [fetchBackups]);

  const handleCreateBackup = async () => {
    setCreating(true);
    setError(null);
    try {
      await api.post<{ jobId: string }>('/admin/backup', {});
      // Refresh list after creating backup
      setTimeout(fetchBackups, 2000);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to create backup';
      setError(msg);
    } finally {
      setCreating(false);
    }
  };

  const handlePrepareRestore = async (filename: string) => {
    setPreparing(filename);
    setError(null);
    setPrepareError(null);
    setCopied(false);
    try {
      const response = await api.post<PrepareRestoreResponse>(
        '/admin/restore/prepare',
        { filename },
      );
      setPrepared(response.data);
    } catch (err: unknown) {
      const code = err && typeof err === 'object' && 'code' in err
        ? String((err as { code: unknown }).code)
        : 'HTTP_ERROR';
      const msg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : 'Failed to prepare restore';
      setPrepareError(prepareErrorNotice(code, msg));
    } finally {
      setPreparing(null);
    }
  };

  const handleCopyCommand = async () => {
    if (!prepared) return;
    try {
      await navigator.clipboard.writeText(preparedView(prepared).copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Select the command and copy it manually.');
    }
  };

  const view = prepared ? preparedView(prepared) : null;

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <div style={titleStyle}>Database Backups</div>
        <button
          style={creating || prepared ? createBtnDisabled : createBtn}
          onClick={handleCreateBackup}
          disabled={creating || prepared !== null}
        >
          {creating ? 'Creating...' : 'Create Backup'}
        </button>
      </div>

      {prepareError?.kind === 'maintenance' && (
        <div style={maintenanceBannerStyle}>{prepareError.text}</div>
      )}

      {error && <div style={errorBannerStyle}>{error}</div>}

      {prepareError?.kind === 'error' && (
        <div style={errorBannerStyle}>{prepareError.text}</div>
      )}

      {view && (
        <div style={panelStyle}>
          <div style={panelHeaderStyle}>
            <div style={panelTitleStyle}>Restore prepared: {view.filename}</div>
            <button style={createBtn} onClick={handleCopyCommand}>
              {copied ? 'Copied' : 'Copy command'}
            </button>
          </div>
          <pre style={commandStyle}>{view.command}</pre>
          <div style={panelMetaStyle}>{view.meta}</div>
          <div style={noticeStyle}>{view.notice}</div>
        </div>
      )}

      {loading ? (
        <div style={loadingStyle}>Loading backups...</div>
      ) : backups.length === 0 ? (
        <div style={emptyStyle}>No backups yet. Click "Create Backup" to get started.</div>
      ) : (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Filename</th>
              <th style={thStyle}>Size</th>
              <th style={thStyle}>Created</th>
              <th style={thStyle}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {backups.map((backup) => (
              <tr key={backup.filename}>
                <td style={tdStyle}>{backup.filename}</td>
                <td style={tdStyle}>{formatSize(backup.sizeBytes)}</td>
                <td style={tdStyle}>{new Date(backup.createdAt).toLocaleString()}</td>
                <td style={tdStyle}>
                  <button
                    style={preparing === backup.filename ? createBtnDisabled : secondaryBtn}
                    onClick={() => handlePrepareRestore(backup.filename)}
                    disabled={preparing === backup.filename}
                  >
                    {preparing === backup.filename ? 'Preparing...' : 'Prepare restore'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
