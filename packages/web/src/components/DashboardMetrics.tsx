interface DashboardMetricsProps {
  monthlyTotal: number;
  currentStreak: number;
  weeklyTotal: number;
}

const cardContainerStyle: React.CSSProperties = {
  display: 'flex',
  gap: '16px',
};

const cardStyle: React.CSSProperties = {
  flex: 1,
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
  textAlign: 'center',
};

const labelStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-400)',
  fontWeight: 500,
  marginBottom: '8px',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
};

const valueStyle: React.CSSProperties = {
  fontSize: '28px',
  fontWeight: 700,
  color: 'var(--color-gray-900)',
  lineHeight: 1.2,
};

const unitStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-600)',
  fontWeight: 400,
  marginTop: '4px',
};

export function DashboardMetrics({ monthlyTotal, currentStreak, weeklyTotal }: DashboardMetricsProps) {
  return (
    <div style={cardContainerStyle}>
      <div style={cardStyle}>
        <div style={labelStyle}>Monthly</div>
        <div style={valueStyle}>{monthlyTotal.toFixed(1)}</div>
        <div style={unitStyle}>km</div>
      </div>
      <div style={cardStyle}>
        <div style={labelStyle}>Streak</div>
        <div style={valueStyle}>{currentStreak}</div>
        <div style={unitStyle}>days</div>
      </div>
      <div style={cardStyle}>
        <div style={labelStyle}>This Week</div>
        <div style={valueStyle}>{weeklyTotal.toFixed(1)}</div>
        <div style={unitStyle}>km</div>
      </div>
    </div>
  );
}
