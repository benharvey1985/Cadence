import { useEffect, useState, useCallback } from 'react';
import { api } from '../../api/client';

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

const errorStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '24px',
  color: '#dc2626',
  background: '#fef2f2',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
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

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AdminBackups() {
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <div style={titleStyle}>Database Backups</div>
        <button
          style={creating ? createBtnDisabled : createBtn}
          onClick={handleCreateBackup}
          disabled={creating}
        >
          {creating ? 'Creating...' : 'Create Backup'}
        </button>
      </div>

      {error && (
        <div style={{ padding: '12px 20px', background: '#fef2f2', color: '#991b1b', fontSize: '14px' }}>
          {error}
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
            </tr>
          </thead>
          <tbody>
            {backups.map((backup) => (
              <tr key={backup.filename}>
                <td style={tdStyle}>{backup.filename}</td>
                <td style={tdStyle}>{formatSize(backup.sizeBytes)}</td>
                <td style={tdStyle}>{new Date(backup.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
