import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

interface PaceTrendData {
  week: string;
  avgPace: number;
  runCount: number;
}

interface PaceTrendChartProps {
  data: PaceTrendData[];
}

function formatWeek(week: string): string {
  // week is "2026-W30" format
  try {
    const [, weekNum] = week.split('-W');
    return `W${weekNum}`;
  } catch {
    return week;
  }
}

const sectionStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  marginBottom: '16px',
};

export function PaceTrendChart({ data }: PaceTrendChartProps) {
  return (
    <div style={sectionStyle}>
      <div style={sectionTitleStyle}>Pace Trend (10-Week Rolling Average)</div>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data}>
          <XAxis
            dataKey="week"
            tick={{ fontSize: 11 }}
            tickFormatter={formatWeek}
          />
          <YAxis
            tick={{ fontSize: 11 }}
            reversed
            domain={['dataMin - 0.5', 'dataMax + 0.5']}
            unit=" min/km"
          />
          <Tooltip
            formatter={(value) =>
              typeof value === 'number' ? `${value.toFixed(2)} min/km` : String(value ?? '')
            }
            labelFormatter={(label) => typeof label === 'string' ? formatWeek(label) : label}
          />
          <Line
            type="monotone"
            dataKey="avgPace"
            stroke="#2563eb"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
