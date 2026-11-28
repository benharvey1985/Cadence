import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { WorkoutForm, type WorkoutFormData } from '../components/WorkoutForm';
import {
  BeginnerWorkoutForm,
  type BeginnerWorkoutFormData,
} from '../components/BeginnerWorkoutForm';
import type { ScheduledWorkout, WorkoutPrescription } from '../types/training';
import {
  addUtcDays,
  formatCalendarDate,
  getErrorMessage,
  getUtcDateString,
  getUtcWeekStartForDate,
  isValidUtcDateString,
} from '../utils/training';

interface PlannedWorkoutValues {
  planWorkoutId: string | null;
  date: string;
  distanceKm?: number | null;
  durationMinutes?: number | null;
  perceivedEffort?: number | null;
  notes?: string | null;
  description?: string;
  prescription?: WorkoutPrescription | null;
  plannedDurationMinutes?: number | null;
}

interface WeeklyLookup {
  days: ScheduledWorkout[];
}

const pageStyle: Record<string, CSSProperties> = {
  container: {
    maxWidth: '640px',
    margin: '0 auto',
  },
  title: {
    fontSize: '22px',
    lineHeight: 1.3,
    fontWeight: 700,
    letterSpacing: '-0.01em',
    color: 'var(--color-gray-900)',
    marginBottom: '6px',
  },
  subtitle: {
    color: 'var(--color-gray-600)',
    fontSize: '13px',
    lineHeight: 1.5,
    marginBottom: '20px',
  },
  loading: {
    padding: '24px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    background: 'var(--color-white)',
  },
  skeleton: {
    display: 'block',
    height: '14px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-gray-200)',
    animation: 'cadence-operate-pulse 1.4s ease-in-out infinite',
  },
  error: {
    padding: '12px 14px',
    background: 'var(--color-red-light)',
    color: 'var(--color-red)',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    fontSize: '13px',
    lineHeight: 1.5,
    marginBottom: '16px',
  },
  searchError: {
    padding: '14px 16px',
    background: 'var(--color-red-light)',
    color: 'var(--color-red)',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  retry: {
    minHeight: '36px',
    marginTop: '12px',
    padding: '7px 12px',
    border: '1px solid var(--color-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-red)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  freeFormLink: {
    display: 'inline-block',
    marginTop: '12px',
    color: 'var(--color-primary)',
    fontSize: '13px',
    fontWeight: 600,
    textUnderlineOffset: '3px',
  },
};

export default function LogWorkout() {
  const { planWorkoutId } = useParams<{ planWorkoutId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestedDate = searchParams.get('date');
  const contextDate = requestedDate && isValidUtcDateString(requestedDate)
    ? requestedDate
    : getUtcDateString();

  const [initialValues, setInitialValues] = useState<PlannedWorkoutValues | null>(
    planWorkoutId ? null : { planWorkoutId: null, date: contextDate },
  );
  const [loadingPlan, setLoadingPlan] = useState(Boolean(planWorkoutId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const targetWorkoutId = planWorkoutId ?? '';
    if (!targetWorkoutId) {
      setInitialValues({ planWorkoutId: null, date: contextDate });
      setLoadingPlan(false);
      setLoadError(null);
      return;
    }

    let cancelled = false;

    async function fetchPlannedWorkout() {
      setLoadingPlan(true);
      setLoadError(null);
      try {
        const requestedWeekStart = getUtcWeekStartForDate(contextDate);
        const candidateWeeks = [
          requestedWeekStart,
          addUtcDays(requestedWeekStart, -7),
          addUtcDays(requestedWeekStart, 7),
        ];
        let planned: ScheduledWorkout | undefined;
        let matchedWeekStart = requestedWeekStart;

        for (const weekStart of candidateWeeks) {
          const response = await api.get<WeeklyLookup>(`/workouts/weekly?date=${weekStart}`);
          planned = response.data.days.find((workout) => workout.id === targetWorkoutId);
          if (planned) {
            matchedWeekStart = weekStart;
            break;
          }
          if (cancelled) return;
        }

        if (cancelled) return;
        if (!planned) {
          throw new Error('This planned workout could not be found in the surrounding weeks.');
        }

        const scheduledDate = planned.scheduledDate ?? addUtcDays(matchedWeekStart, planned.dayIndex);
        setInitialValues({
          planWorkoutId: targetWorkoutId,
          date: scheduledDate,
          distanceKm: planned.distanceKm ? Number(planned.distanceKm) : null,
          durationMinutes: planned.durationMinutes,
          description: `${planned.workoutType}: ${planned.description ?? ''}`.trim(),
          prescription: planned.prescription,
          plannedDurationMinutes: planned.plannedDurationMinutes,
        });
      } catch (error: unknown) {
        if (!cancelled) {
          setLoadError(getErrorMessage(error, 'The planned workout could not be loaded.'));
          setInitialValues(null);
        }
      } finally {
        if (!cancelled) setLoadingPlan(false);
      }
    }

    void fetchPlannedWorkout();
    return () => {
      cancelled = true;
    };
  }, [planWorkoutId, contextDate, reloadKey]);

  async function handleSubmit(data: WorkoutFormData | BeginnerWorkoutFormData) {
    setSubmitError(null);
    try {
      await api.post('/workouts', data);
      navigate('/week');
    } catch (error: unknown) {
      setSubmitError(getErrorMessage(error, 'The workout could not be saved. Try again.'));
    }
  }

  function handleCancel() {
    navigate('/week');
  }

  if (loadingPlan) {
    return (
      <div style={pageStyle.container}>
        <h1 style={pageStyle.title}>Log planned workout</h1>
        <p style={pageStyle.subtitle}>Loading the scheduled session and its prescription.</p>
        <div style={pageStyle.loading} aria-busy="true" role="status">
          <span className="cadence-operate-skeleton" style={{ ...pageStyle.skeleton, width: '60%', height: '20px', marginBottom: '20px' }} />
          <span className="cadence-operate-skeleton" style={{ ...pageStyle.skeleton, width: '100%', height: '42px', marginBottom: '14px' }} />
          <span className="cadence-operate-skeleton" style={{ ...pageStyle.skeleton, width: '80%', height: '42px' }} />
        </div>
      </div>
    );
  }

  if (loadError && !initialValues) {
    return (
      <div style={pageStyle.container}>
        <h1 style={pageStyle.title}>Log planned workout</h1>
        <div style={pageStyle.searchError} role="alert">
          {loadError} Try again, or log this run as a free-form workout.
          <div>
            <button
              type="button"
              className="cadence-operate-focus"
              style={pageStyle.retry}
              onClick={() => setReloadKey((current) => current + 1)}
            >
              Try again
            </button>
          </div>
          <Link to={`/log?date=${contextDate}`} style={pageStyle.freeFormLink}>
            Log a free-form workout instead
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={pageStyle.container}>
      <h1 style={pageStyle.title}>
        {planWorkoutId ? 'Log planned workout' : 'Log workout'}
      </h1>
      <p style={pageStyle.subtitle}>
        {initialValues?.prescription
          ? `Record the outcome for ${formatCalendarDate(initialValues.date)}. Your check-in guides the next recommendation.`
          : 'Record distance, duration, and any details you want to keep.'}
      </p>

      {submitError && <div style={pageStyle.error} role="alert">{submitError}</div>}

      {initialValues?.prescription && planWorkoutId && (
        <BeginnerWorkoutForm
          planWorkoutId={planWorkoutId}
          date={initialValues.date}
          prescription={initialValues.prescription}
          plannedDurationMinutes={initialValues.plannedDurationMinutes}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      )}

      {initialValues && !initialValues.prescription && (
        <WorkoutForm
          initialValues={initialValues}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
          submitLabel={planWorkoutId ? 'Log planned workout' : 'Save workout'}
        />
      )}
    </div>
  );
}
