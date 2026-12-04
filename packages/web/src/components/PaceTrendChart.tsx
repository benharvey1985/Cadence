import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Card, EmptyState, SectionHeading } from './ui';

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

function formatPace(pace: number): string {
  const minutes = Math.floor(pace);
  const seconds = Math.round((pace - minutes) * 60);
  return `${minutes}:${String(seconds).padStart(2, '0')} /km`;
}

const tooltipStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  border: '1px solid var(--color-gray-200)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-md)',
  fontSize: '12px',
  padding: '8px 10px',
};

export function PaceTrendChart({ data }: PaceTrendChartProps) {
  if (data.length < 2) {
    return (
      <Card>
        <SectionHeading title="Pace trend" />
        <EmptyState
          title="No pace trend yet"
          description="A trend needs at least two weeks of runs. Log another week and the rolling average appears here."
        />
      </Card>
    );
  }

  const paces = data.map((d) => d.avgPace);
  const min = Math.min(...paces);
  const max = Math.max(...paces);
  const pad = Math.max((max - min) * 0.25, 0.15);

  return (
    <Card>
      <SectionHeading title="Pace trend" />
      <p style={{ fontSize: '13px', color: 'var(--color-gray-500)', marginTop: '-10px', marginBottom: '14px' }}>
        10-week rolling average · lower is faster
      </p>
      <div
        role="img"
        aria-label={`Average pace by week: ${data.map((d) => `${formatWeek(d.week)}, ${formatPace(d.avgPace)}`).join('; ')}`}
      >
        <ResponsiveContainer width="100%" height={230}>
          <AreaChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 4 }}>
            <defs>
              <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1d4ed8" stopOpacity={0.22} />
                <stop offset="100%" stopColor="#1d4ed8" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="week"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickFormatter={formatWeek}
              dy={6}
            />
            <YAxis
              reversed
              domain={[min - pad, max + pad]}
              axisLine={false}
              tickLine={false}
              width={56}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickFormatter={(value: number) => {
                const m = Math.floor(value);
                return `${m}:${String(Math.round((value - m) * 60)).padStart(2, '0')}`;
              }}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={{ color: 'var(--color-gray-900)', fontWeight: 600, marginBottom: '2px' }}
              formatter={(value) => [
                typeof value === 'number' ? formatPace(value) : String(value ?? ''),
                'Average pace',
              ]}
              labelFormatter={(label) => typeof label === 'string' ? formatWeek(label) : label}
            />
            <Area
              type="monotone"
              dataKey="avgPace"
              stroke="#1d4ed8"
              strokeWidth={2.5}
              fill="url(#paceFill)"
              dot={{ r: 3, fill: '#ffffff', stroke: '#1d4ed8', strokeWidth: 2 }}
              activeDot={{ r: 5, fill: '#1d4ed8' }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
