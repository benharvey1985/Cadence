import { DayCell } from './DayCell';

interface WorkoutActual {
  id: string;
  date: string;
  distanceKm: string | null;
  durationMinutes: number;
  perceivedEffort: number | null;
  notes: string | null;
}

interface Workout {
  id: string;
  dayIndex: number;
  workoutType: string;
  description: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  paceTarget: string | null;
  status: 'planned' | 'logged';
  actual: WorkoutActual | null;
}

interface FreeFormLog {
  id: string;
  distanceKm: string;
  durationMinutes: number;
}

interface FreeFormDay {
  date: string;
  logs: FreeFormLog[];
}

interface CalendarGridProps {
  days: Workout[];
  weekStart: Date;
  onWorkoutLogged?: () => void;
  expandedDay?: string | null;
  onToggleExpand?: (dayDate: string) => void;
  freeFormDays?: FreeFormDay[];
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const gridStyle: Record<string, React.CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    gap: '8px',
  },
};

export function CalendarGrid({
  days,
  weekStart,
  onWorkoutLogged,
  expandedDay,
  onToggleExpand,
  freeFormDays = [],
}: CalendarGridProps) {
  // Build a lookup map of workouts by dayIndex
  const workoutsByDayIndex = new Map<number, Workout[]>();
  for (const workout of days) {
    const existing = workoutsByDayIndex.get(workout.dayIndex) || [];
    existing.push(workout);
    workoutsByDayIndex.set(workout.dayIndex, existing);
  }

  // Build a lookup map of free-form logs by date string
  const freeFormByDate = new Map<string, FreeFormLog[]>();
  for (const ffDay of freeFormDays) {
    freeFormByDate.set(ffDay.date, ffDay.logs);
  }

  const cells = DAY_NAMES.map((dayName, index) => {
    const cellDate = new Date(weekStart);
    cellDate.setDate(cellDate.getDate() + index);
    const dateStr = cellDate.toISOString().split('T')[0];
    const cellWorkouts = workoutsByDayIndex.get(index) || [];
    const cellFreeForm = freeFormByDate.get(dateStr) || [];
    const isExpanded = expandedDay === dateStr;

    return (
      <DayCell
        key={index}
        dayName={dayName}
        date={cellDate}
        workouts={cellWorkouts}
        freeFormLogs={cellFreeForm}
        onWorkoutLogged={onWorkoutLogged}
        expanded={isExpanded}
        onToggleExpand={() => onToggleExpand?.(dateStr)}
      />
    );
  });

  return <div style={gridStyle.grid}>{cells}</div>;
}
