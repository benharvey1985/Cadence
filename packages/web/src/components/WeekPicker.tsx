import { format } from 'date-fns';

interface WeekPickerProps {
  weekStart: Date;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}

const containerStyle: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 0',
    marginBottom: '16px',
  },
  label: {
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--color-gray-800)',
  },
  buttonGroup: {
    display: 'flex',
    gap: '8px',
  },
  button: {
    padding: '8px 12px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    fontSize: '16px',
    lineHeight: 1,
    color: 'var(--color-gray-600)',
  },
};

export function WeekPicker({ weekStart, onPrevWeek, onNextWeek }: WeekPickerProps) {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  return (
    <div style={containerStyle.container}>
      <span style={containerStyle.label}>
        Week of {format(weekStart, 'MMM d, yyyy')}
      </span>
      <div style={containerStyle.buttonGroup}>
        <button style={containerStyle.button} onClick={onPrevWeek} aria-label="Previous week">
          ←
        </button>
        <button style={containerStyle.button} onClick={onNextWeek} aria-label="Next week">
          →
        </button>
      </div>
    </div>
  );
}
