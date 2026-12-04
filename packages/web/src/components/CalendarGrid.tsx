import type { FreeFormDay, FreeFormLog, SafetyLock, ScheduledWorkout } from '../types/training';
import { addUtcDays, getUtcDateString } from '../utils/training';
import { DayCell } from './DayCell';

interface CalendarGridProps {
  days: ScheduledWorkout[];
  weekStart: string;
  activeSafetyLock?: SafetyLock | null;
  expandedDay?: string | null;
  onToggleExpand?: (dayDate: string) => void;
  freeFormDays?: FreeFormDay[];
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarGrid({
  days,
  weekStart,
  activeSafetyLock = null,
  expandedDay,
  onToggleExpand,
  freeFormDays = [],
}: CalendarGridProps) {
  const workoutsByDate = new Map<string, ScheduledWorkout[]>();
  for (const workout of days) {
    const workoutDate = workout.scheduledDate ?? addUtcDays(weekStart, workout.dayIndex);
    const existing = workoutsByDate.get(workoutDate) ?? [];
    existing.push(workout);
    workoutsByDate.set(workoutDate, existing);
  }

  const freeFormByDate = new Map<string, FreeFormLog[]>();
  for (const freeFormDay of freeFormDays) {
    if ('logs' in freeFormDay) {
      freeFormByDate.set(freeFormDay.date, freeFormDay.logs);
    } else {
      const existing = freeFormByDate.get(freeFormDay.date) ?? [];
      existing.push(freeFormDay);
      freeFormByDate.set(freeFormDay.date, existing);
    }
  }

  const today = getUtcDateString();

  return (
    <div className="cadence-week-grid" role="list" aria-label="Seven-day training schedule">
      {DAY_NAMES.map((dayName, index) => {
        const date = addUtcDays(weekStart, index);
        const cellWorkouts = workoutsByDate.get(date) ?? [];
        const cellFreeForm = freeFormByDate.get(date) ?? [];
        const isExpanded = expandedDay === date;

        return (
          <DayCell
            key={date}
            dayName={dayName}
            date={date}
            workouts={cellWorkouts}
            activeSafetyLock={activeSafetyLock}
            freeFormLogs={cellFreeForm}
            expanded={isExpanded}
            onToggleExpand={() => onToggleExpand?.(date)}
            isToday={date === today}
          />
        );
      })}
    </div>
  );
}
