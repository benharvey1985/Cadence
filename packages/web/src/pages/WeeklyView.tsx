import { useState, useEffect, useCallback } from 'react';
import { startOfWeek, addWeeks, subWeeks, format } from 'date-fns';
import { WeekPicker } from '../components/WeekPicker';
import { CalendarGrid } from '../components/CalendarGrid';
import { api } from '../api/client';

interface WorkoutActual {
  id: string;
  date: string;
  distanceKm: string;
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

interface WeeklyData {
  weekStart: string;
  weekEnd: string;
  weekNumber: number;
  phase: string;
  days: Workout[];
  freeFormDays: FreeFormDay[];
}

interface WeeklyResponse {
  data: WeeklyData;
  meta?: { weekStart: string };
}

const containerStyle: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  loading: {
    textAlign: 'center' as const,
    padding: '48px',
    color: 'var(--color-gray-600)',
    fontSize: '16px',
  },
  error: {
    textAlign: 'center' as const,
    padding: '24px',
    color: '#dc2626',
    background: '#fef2f2',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
  },
};

export default function WeeklyView() {
  const today = new Date();
  const [currentWeekStart, setCurrentWeekStart] = useState(() =>
    startOfWeek(today, { weekStartsOn: 0 }),
  );
  const [weeklyData, setWeeklyData] = useState<WeeklyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const fetchWeeklyData = useCallback(async (weekStart: Date) => {
    setLoading(true);
    setError(null);
    try {
      const dateStr = format(weekStart, 'yyyy-MM-dd');
      const response = await api.get<WeeklyData>(`/workouts/weekly?date=${dateStr}`);
      setWeeklyData(response.data);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load weekly data';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWeeklyData(currentWeekStart);
  }, [currentWeekStart, fetchWeeklyData]);

  const handlePrevWeek = useCallback(() => {
    setCurrentWeekStart((prev) => subWeeks(prev, 1));
  }, []);

  const handleNextWeek = useCallback(() => {
    setCurrentWeekStart((prev) => addWeeks(prev, 1));
  }, []);

  const handleWorkoutLogged = useCallback(() => {
    fetchWeeklyData(currentWeekStart);
  }, [currentWeekStart, fetchWeeklyData]);

  const handleToggleExpand = useCallback((dayDate: string) => {
    setExpandedDay((prev) => (prev === dayDate ? null : dayDate));
  }, []);

  return (
    <div style={containerStyle.container}>
      <WeekPicker
        weekStart={currentWeekStart}
        onPrevWeek={handlePrevWeek}
        onNextWeek={handleNextWeek}
      />

      {loading && <div style={containerStyle.loading}>Loading...</div>}

      {error && <div style={containerStyle.error}>{error}</div>}

      {!loading && !error && weeklyData && (
        <CalendarGrid
          days={weeklyData.days}
          weekStart={currentWeekStart}
          onWorkoutLogged={handleWorkoutLogged}
          expandedDay={expandedDay}
          onToggleExpand={handleToggleExpand}
          freeFormDays={weeklyData.freeFormDays}
        />
      )}
    </div>
  );
}
