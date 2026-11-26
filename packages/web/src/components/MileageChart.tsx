import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, type BarRectangleItem } from 'recharts';
import { format } from 'date-fns';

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

const breakdownSectionStyle: React.CSSProperties = {
  marginTop: '16px',
  padding: '12px 16px',
  background: 'var(--color-gray-50)',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-gray-200)',
};

const breakdownTitleStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 600,
  color: 'var(--color-gray-800)',
  marginBottom: '8px',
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

export function MileageChart({ data, onBarClick, selectedMonth }: MileageChartProps) {
  const currentMonth = format(new Date(), 'yyyy-MM');

  const handleClick = (entry: BarRectangleItem) => {
    const month = entry.payload?.month;
    if (onBarClick && typeof month === 'string' && month) {
      onBarClick(month);
    }
  };

  const selectedEntry = selectedMonth ? data.find((d) => d.month === selectedMonth) : null;

  return (
    <div style={sectionStyle}>
      <div style={sectionTitleStyle}>Monthly Mileage</div>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data}>
          <XAxis dataKey="month" tick={{ fontSize: 12 }} tickFormatter={formatMonth} />
          <YAxis unit=" km" tick={{ fontSize: 12 }} />
          <Tooltip
            formatter={(value) =>
              typeof value === 'number' ? `${value.toFixed(1)} km` : String(value ?? '')
            }
            labelFormatter={(label) => typeof label === 'string' ? formatMonth(label) : label}
          />
          <Bar
            dataKey="totalDistance"
            radius={[4, 4, 0, 0]}
            onClick={handleClick}
            cursor={onBarClick ? 'pointer' : 'default'}
          >
            {data.map((entry, i) => {
              let fill = 'var(--color-primary-light)';
              if (entry.month === selectedMonth) {
                fill = '#1d4ed8'; // darker blue for selected month
              } else if (entry.month === currentMonth) {
                fill = 'var(--color-primary)'; // primary blue for current month
              }
              return <Cell key={i} fill={fill} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      {selectedMonth && selectedEntry && (
        <div style={breakdownSectionStyle}>
          <div style={breakdownTitleStyle}>
            Weekly Breakdown — {formatMonth(selectedMonth)}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--color-gray-600)' }}>
            Total: {selectedEntry.totalDistance.toFixed(1)} km across {selectedEntry.runCount} runs
          </div>
          <p style={{ fontSize: '12px', color: 'var(--color-gray-400)', marginTop: '8px' }}>
            Click the same month again to collapse this breakdown.
          </p>
        </div>
      )}
    </div>
  );
}
