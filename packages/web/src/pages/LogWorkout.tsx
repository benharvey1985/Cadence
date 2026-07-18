import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { format, startOfWeek } from 'date-fns';
import { api } from '../api/client';
import { WorkoutForm, type WorkoutFormData } from '../components/WorkoutForm';

interface WeeklyWorkout {
  id: string;
  dayIndex: number;
  workoutType: string;
  description: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  paceTarget: string | null;
  status: 'planned' | 'logged';
}

interface WeeklyData {
  weekStart: string;
  days: WeeklyWorkout[];
}

interface WeeklyResponse {
  data: WeeklyData;
}

const pageStyle: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: '520px',
    margin: '0 auto',
  },
  title: {
    fontSize: '20px',
    fontWeight: 700,
    color: 'var(--color-gray-900)',
    marginBottom: '20px',
  },
  loading: {
    textAlign: 'center' as const,
    padding: '48px',
    color: 'var(--color-gray-600)',
  },
  error: {
    padding: '12px 16px',
    background: '#fef2f2',
    color: '#dc2626',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    marginBottom: '16px',
  },
  searchError: {
    padding: '12px 16px',
    background: '#fef2f2',
    color: '#dc2626',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
  },
};

export default function LogWorkout() {
  const { planWorkoutId } = useParams<{ planWorkoutId?: string }>();
  const navigate = useNavigate();

  const [initialValues, setInitialValues] = useState<{
    planWorkoutId?: string | null;
    date?: string;
    distanceKm?: number | null;
    durationMinutes?: number | null;
    perceivedEffort?: number | null;
    notes?: string | null;
    description?: string;
  } | null>(planWorkoutId ? null : { planWorkoutId: null });

  const [loadingPlan, setLoadingPlan] = useState(!!planWorkoutId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fetch planned workout details when planWorkoutId is present
  useEffect(() => {
    if (!planWorkoutId) return;

    let cancelled = false;

    async function fetchPlannedWorkout() {
      setLoadingPlan(true);
      setLoadError(null);
      try {
        const today = new Date();
        const weekStart = startOfWeek(today, { weekStartsOn: 0 });
        const dateStr = format(weekStart, 'yyyy-MM-dd');

        // Fetch weekly data to find the planned workout
        const response = await api.get<WeeklyData>(`/workouts/weekly?date=${dateStr}`);

        if (cancelled) return;

        const allDays = response.data.days || [];
        const planned = allDays.find((w) => w.id === planWorkoutId);

        if (planned) {
          // Compute the date from weekStart + dayIndex
          const workoutDate = new Date(weekStart);
          workoutDate.setDate(workoutDate.getDate() + planned.dayIndex);

          setInitialValues({
            planWorkoutId,
            date: format(workoutDate, 'yyyy-MM-dd'),
            distanceKm: planned.distanceKm ? Number(planned.distanceKm) : null,
            durationMinutes: planned.durationMinutes,
            description: `${planned.workoutType}: ${planned.description}`,
          });
        } else {
          // Try previous/next weeks to find the workout
          // For now, just set date to today with no prefilled values
          setInitialValues({
            planWorkoutId,
            date: format(today, 'yyyy-MM-dd'),
            description: 'Planned workout',
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err && typeof err === 'object' && 'message' in err
              ? (err as { message: string }).message
              : 'Failed to load planned workout';
          setLoadError(msg);
          setInitialValues({ planWorkoutId, date: format(new Date(), 'yyyy-MM-dd') });
        }
      } finally {
        if (!cancelled) setLoadingPlan(false);
      }
    }

    fetchPlannedWorkout();

    return () => {
      cancelled = true;
    };
  }, [planWorkoutId]);

  async function handleSubmit(data: WorkoutFormData) {
    setSubmitError(null);
    try {
      await api.post('/api/workouts', {
        ...data,
        planWorkoutId: planWorkoutId || null,
      });
      navigate('/week');
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to save workout';
      setSubmitError(msg);
    }
  }

  function handleCancel() {
    navigate('/week');
  }

  // Loading state while fetching planned workout
  if (loadingPlan) {
    return (
      <div style={pageStyle.container}>
        <h1 style={pageStyle.title}>Log Workout</h1>
        <div style={pageStyle.loading}>Loading planned workout...</div>
      </div>
    );
  }

  // Error fetching planned workout
  if (loadError && !initialValues) {
    return (
      <div style={pageStyle.container}>
        <h1 style={pageStyle.title}>Log Workout</h1>
        <div style={pageStyle.loading}>
          <div style={pageStyle.searchError}>{loadError}</div>
          <p style={{ marginTop: '12px', color: 'var(--color-gray-600)' }}>
            Could not load planned workout details. Try logging as a free-form workout instead.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={pageStyle.container}>
      <h1 style={pageStyle.title}>
        {planWorkoutId ? 'Log Planned Workout' : 'Log Workout'}
      </h1>

      {submitError && <div style={pageStyle.error}>{submitError}</div>}

      {initialValues && (
        <WorkoutForm
          initialValues={initialValues}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
          submitLabel={planWorkoutId ? 'Log Planned Workout' : 'Save Workout'}
        />
      )}
    </div>
  );
}
