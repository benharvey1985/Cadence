import { useEffect, useState, useCallback, useRef } from 'react';
import { api } from '../../api/client';

interface LogResponse {
  lines: string[];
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

const controlsStyle: React.CSSProperties = {
  display: 'flex',
  gap: '12px',
  alignItems: 'center',
};

const selectStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  background: 'var(--color-white)',
};

const logContainerStyle: React.CSSProperties = {
  padding: '16px 20px',
  maxHeight: '600px',
  overflow: 'auto',
  fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
  fontSize: '12px',
  lineHeight: 1.6,
  background: '#1e1e2e',
  color: '#cdd6f4',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
};

const logLineStyle: React.CSSProperties = {
  padding: '2px 0',
  borderBottom: '1px solid rgba(255,255,255,0.05)',
};

const loadingStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '40px',
  color: 'var(--color-gray-400)',
  fontSize: '14px',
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

const refreshBtn: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-gray-100)',
  color: 'var(--color-gray-700)',
};

const autoRefreshActive: React.CSSProperties = {
  ...btnBase,
  background: '#e0e7ff',
  color: '#4338ca',
};

const autoRefreshInactive: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-gray-100)',
  color: 'var(--color-gray-500)',
};

export default function AdminLogs() {
  const [lines, setLines] = useState<string[]>([]);
  const [level, setLevel] = useState('error');
  const [limit, setLimit] = useState(100);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const logEndRef = useRef<HTMLDivElement>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('level', level);
      params.set('limit', String(limit));
      const response = await api.get<LogResponse>(`/admin/logs?${params}`);
      setLines(response.data.lines);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to load logs';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [level, limit]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Auto-refresh via interval
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchLogs, 10_000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchLogs]);

  // Scroll to bottom when lines change
  useEffect(() => {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [lines]);

  function getLinePreview(line: string): string {
    try {
      const parsed = JSON.parse(line);
      const levelStr = parsed.level ?? '';
      const msg = parsed.msg ?? parsed.message ?? '';
      const time = parsed.time ? new Date(parsed.time).toISOString() : '';
      return `[${time}] [${levelStr}] ${msg}  ${JSON.stringify(parsed)}`;
    } catch {
      return line;
    }
  }

  function getLineColor(line: string): string {
    if (line.includes('"level":"error"') || line.includes('"level":"ERROR"') || line.includes('"level":50')) return '#f38ba8';
    if (line.includes('"level":"warn"') || line.includes('"level":"WARN"') || line.includes('"level":40')) return '#fab387';
    if (line.includes('"level":"info"') || line.includes('"level":"INFO"') || line.includes('"level":30')) return '#89b4fa';
    if (line.includes('"level":"debug"') || line.includes('"level":"DEBUG"') || line.includes('"level":20')) return '#a6e3a1';
    return '#cdd6f4';
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <div style={titleStyle}>Log Viewer</div>
        <div style={controlsStyle}>
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            style={selectStyle}
          >
            <option value="error">Error</option>
            <option value="warn">Warning</option>
            <option value="info">Info</option>
            <option value="debug">Debug</option>
            <option value="all">All</option>
          </select>
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            style={selectStyle}
          >
            <option value={50}>50 lines</option>
            <option value={100}>100 lines</option>
            <option value={200}>200 lines</option>
            <option value={500}>500 lines</option>
          </select>
          <button
            style={autoRefresh ? autoRefreshActive : autoRefreshInactive}
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            {autoRefresh ? 'Auto-refresh ON' : 'Auto-refresh'}
          </button>
          <button style={refreshBtn} onClick={fetchLogs}>
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 20px', background: '#fef2f2', color: '#991b1b', fontSize: '14px' }}>
          {error}
        </div>
      )}

      {loading && lines.length === 0 ? (
        <div style={loadingStyle}>Loading logs...</div>
      ) : lines.length === 0 ? (
        <div style={{ ...loadingStyle, color: 'var(--color-gray-400)' }}>
          No log entries found for the selected level.
        </div>
      ) : (
        <div style={logContainerStyle}>
          {lines.map((line, i) => (
            <div
              key={i}
              style={{ ...logLineStyle, color: getLineColor(line) }}
            >
              {getLinePreview(line)}
            </div>
          ))}
          <div ref={logEndRef} />
        </div>
      )}
    </div>
  );
}
