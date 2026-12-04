interface DashboardMetricsProps {
  monthlyTotal: number;
  currentStreak: number;
  weeklyTotal: number;
}

const labelStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--color-gray-500)',
  fontWeight: 600,
  marginBottom: '10px',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
};

const valueRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: '6px',
};

const valueStyle: React.CSSProperties = {
  fontSize: '34px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  lineHeight: 1,
};

const unitStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-500)',
  fontWeight: 500,
};

const hintStyle: React.CSSProperties = {
  marginTop: '8px',
  fontSize: '12px',
  lineHeight: 1.4,
  color: 'var(--color-gray-500)',
};

export function DashboardMetrics({ monthlyTotal, currentStreak, weeklyTotal }: DashboardMetricsProps) {
  const stats = [
    { label: 'Monthly mileage', value: monthlyTotal.toFixed(1), unit: 'km', hint: 'This calendar month' },
    {
      label: 'Current streak',
      value: currentStreak,
      unit: currentStreak === 1 ? 'day' : 'days',
      hint: currentStreak > 0 ? 'Consecutive days with a run' : 'Log a run to start one',
    },
    { label: 'This week', value: weeklyTotal.toFixed(1), unit: 'km', hint: 'Monday to Sunday' },
  ];

  return (
    <div className="cadence-stat-band">
      {stats.map((stat) => (
        <div className="cadence-stat" key={stat.label}>
          <div style={labelStyle}>{stat.label}</div>
          <div style={valueRowStyle}>
            <span className="cadence-num" style={valueStyle}>
              {stat.value}
            </span>
            <span style={unitStyle}>{stat.unit}</span>
          </div>
          <div style={hintStyle}>{stat.hint}</div>
        </div>
      ))}
    </div>
  );
}
