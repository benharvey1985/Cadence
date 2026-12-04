import { useEffect, useState } from 'react';
import { api } from '../../api/client';

interface HealthData {
  dbStatus: string;
  memory: { heapUsed: number; heapTotal: number; rss: number };
  uptime: number;
  uptimeHuman: string;
  version: string;
  poolTotalCount: number;
  timestamp: string;
}

const gridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, 1fr)',
  gap: '16px',
};

const cardStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
};

const cardHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: '12px',
};

const cardTitleStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 600,
  color: 'var(--color-gray-400)',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
};

const cardValueStyle: React.CSSProperties = {
  fontSize: '28px',
  fontWeight: 700,
  color: 'var(--color-gray-900)',
};

const cardSubStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-500)',
  marginTop: '4px',
};

const dotGreen: React.CSSProperties = {
  display: 'inline-block',
  width: '10px',
  height: '10px',
  borderRadius: '50%',
  background: '#16a34a',
  marginRight: '6px',
};

const dotRed: React.CSSProperties = {
  display: 'inline-block',
  width: '10px',
  height: '10px',
  borderRadius: '50%',
  background: '#dc2626',
  marginRight: '6px',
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

const titleStyle: React.CSSProperties = {
  fontSize: '18px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  marginBottom: '16px',
};

const subtitleStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-500)',
  marginTop: '4px',
};

export default function AdminHealth() {
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchHealth() {
      setLoading(true);
      setError(null);
      try {
        const response = await api.get<HealthData>('/admin/health');
        if (!cancelled) {
          setData(response.data);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err && typeof err === 'object' && 'message' in err
            ? (err as { message: string }).message
            : 'Failed to load health data';
          setError(msg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchHealth();
    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchHealth, 30_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  if (loading) {
    return <div style={loadingStyle}>Loading health data...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  if (!data) {
    return null;
  }

  return (
    <div>
      <div style={titleStyle}>Server Health</div>
      <div style={subtitleStyle}>Last updated: {new Date(data.timestamp).toLocaleString()}</div>

      <div style={{ ...gridStyle, marginTop: '16px' }}>
        <div style={cardStyle}>
          <div style={cardHeaderStyle}>
            <span style={cardTitleStyle}>Database</span>
            <span style={data.dbStatus === 'connected' ? dotGreen : dotRed} />
          </div>
          <div style={cardValueStyle}>
            {data.dbStatus === 'connected' ? 'Connected' : 'Error'}
          </div>
          <div style={cardSubStyle}>
            Pool connections: {data.poolTotalCount}
          </div>
        </div>

        <div style={cardStyle}>
          <div style={cardHeaderStyle}>
            <span style={cardTitleStyle}>Memory</span>
          </div>
          <div style={cardValueStyle}>{data.memory.heapUsed} MB</div>
          <div style={cardSubStyle}>
            Heap: {data.memory.heapUsed}/{data.memory.heapTotal} MB &middot; RSS: {data.memory.rss} MB
          </div>
        </div>

        <div style={cardStyle}>
          <div style={cardHeaderStyle}>
            <span style={cardTitleStyle}>Uptime</span>
          </div>
          <div style={cardValueStyle}>{data.uptimeHuman}</div>
          <div style={cardSubStyle}>
            {Math.floor(data.uptime / 86400)} days
          </div>
        </div>

        <div style={cardStyle}>
          <div style={cardHeaderStyle}>
            <span style={cardTitleStyle}>Version</span>
          </div>
          <div style={cardValueStyle}>{data.version}</div>
          <div style={cardSubStyle}>
            Running since {new Date(Date.now() - data.uptime * 1000).toLocaleDateString()}
          </div>
        </div>
      </div>
    </div>
  );
}
