import { format } from 'date-fns';

interface WeekPickerProps {
  weekStart: Date;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '16px',
  padding: '12px 16px',
  background: 'var(--color-white)',
  border: '1px solid var(--color-gray-200)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-sm)',
};

const eyebrowStyle: React.CSSProperties = {
  fontSize: '11px',
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  color: 'var(--color-gray-500)',
  marginBottom: '2px',
};

const labelStyle: React.CSSProperties = {
  fontSize: '15px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const buttonStyle: React.CSSProperties = {
  width: '38px',
  height: '38px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--color-white)',
  border: '1px solid var(--color-gray-200)',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '16px',
  lineHeight: 1,
  color: 'var(--color-gray-600)',
};

export function WeekPicker({ weekStart, onPrevWeek, onNextWeek }: WeekPickerProps) {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  return (
    <div style={containerStyle}>
      <div>
        <div style={eyebrowStyle}>Schedule</div>
        <span style={labelStyle}>
          {format(weekStart, 'MMM d')} – {format(weekEnd, 'MMM d, yyyy')}
        </span>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" className="cadence-week-nav" style={buttonStyle} onClick={onPrevWeek} aria-label="Previous week">
          ←
        </button>
        <button type="button" className="cadence-week-nav" style={buttonStyle} onClick={onNextWeek} aria-label="Next week">
          →
        </button>
      </div>
    </div>
  );
}
