import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, CartesianGrid, LabelList, type BarRectangleItem } from 'recharts';
import { format } from 'date-fns';
import { Card, EmptyState, SectionHeading } from './ui';

interface MileageChartData {
  month: string;
  totalDistance: number;
  runCount: number;
}

interface MileageChartProps {
  data: MileageChartData[];
  onBarClick?: (month: string) => void;
  selectedMonth?: string | null;
}

const breakdownSectionStyle: React.CSSProperties = {
  marginTop: '20px',
  padding: '14px 16px',
  background: 'var(--color-gray-50)',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-gray-200)',
};

function formatMonth(month: string): string {
  // month is "YYYY-MM"
  try {
    const [year, m] = month.split('-');
    const date = new Date(parseInt(year), parseInt(m) - 1, 1);
    return format(date, 'MMM yyyy');
  } catch {
    return month;
  }
}

const tooltipStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  border: '1px solid var(--color-gray-200)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-md)',
  fontSize: '12px',
  padding: '8px 10px',
};

export function MileageChart({ data, onBarClick, selectedMonth }: MileageChartProps) {
  const currentMonth = format(new Date(), 'yyyy-MM');

  const handleClick = (entry: BarRectangleItem) => {
    const month = entry.payload?.month;
    if (onBarClick && typeof month === 'string' && month) {
      onBarClick(month);
    }
  };

  const selectedEntry = selectedMonth ? data.find((d) => d.month === selectedMonth) : null;

  if (data.length === 0) {
    return (
      <Card>
        <SectionHeading title="Monthly mileage" />
        <EmptyState
          title="No mileage yet"
          description="Monthly totals appear here once you log your first run."
        />
      </Card>
    );
  }

  const summary = selectedEntry
    ? `${selectedEntry.totalDistance.toFixed(1)} km across ${selectedEntry.runCount} ${selectedEntry.runCount === 1 ? 'run' : 'runs'} in ${formatMonth(selectedEntry.month)}`
    : 'Kilometres logged each month. Select a bar for the run count.';

  return (
    <Card>
      <SectionHeading title="Monthly mileage" />
      <p style={{ fontSize: '13px', color: 'var(--color-gray-500)', marginTop: '-10px', marginBottom: '14px' }}>
        {summary}
      </p>
      <div
        role="img"
        aria-label={`Monthly mileage: ${data.map((d) => `${formatMonth(d.month)}, ${d.totalDistance.toFixed(1)} kilometres`).join('; ')}`}
      >
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={data} margin={{ top: 18, right: 4, bottom: 0, left: -14 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: '#64748b' }}
              tickFormatter={formatMonth}
              dy={8}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={52}
              tick={{ fontSize: 11, fill: '#64748b' }}
            />
            <Tooltip
              cursor={{ fill: 'rgba(29, 78, 216, 0.06)' }}
              contentStyle={tooltipStyle}
              labelStyle={{ color: 'var(--color-gray-900)', fontWeight: 600, marginBottom: '2px' }}
              formatter={(value) => [
                typeof value === 'number' ? `${value.toFixed(1)} km` : String(value ?? ''),
                'Distance',
              ]}
              labelFormatter={(label) => typeof label === 'string' ? formatMonth(label) : label}
            />
            <Bar
              dataKey="totalDistance"
              isAnimationActive={false}
              maxBarSize={64}
              radius={[6, 6, 0, 0]}
              onClick={handleClick}
              cursor={onBarClick ? 'pointer' : 'default'}
            >
              {data.map((entry, i) => {
                let fill = '#bfdbfe';
                if (entry.month === selectedMonth) fill = '#172554';
                else if (entry.month === currentMonth) fill = '#1d4ed8';
                return <Cell key={i} fill={fill} />;
              })}
              <LabelList
                dataKey="totalDistance"
                position="top"
                formatter={(value: unknown) =>
                  typeof value === 'number' && value > 0 ? `${value.toFixed(0)}` : ''
                }
                style={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {selectedMonth && selectedEntry && (
        <div style={breakdownSectionStyle}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-gray-900)', marginBottom: '4px' }}>
            {formatMonth(selectedMonth)}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--color-gray-600)' }}>
            {selectedEntry.totalDistance.toFixed(1)} km across {selectedEntry.runCount}{' '}
            {selectedEntry.runCount === 1 ? 'run' : 'runs'}
          </div>
          <p style={{ fontSize: '12px', color: 'var(--color-gray-500)', marginTop: '6px' }}>
            Select the same month again to close this breakdown.
          </p>
        </div>
      )}
    </Card>
  );
}
