import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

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

interface DayCellProps {
  dayName: string;
  date: Date;
  workouts: Workout[];
  freeFormLogs?: FreeFormLog[];
  onWorkoutLogged?: () => void;
  expanded?: boolean;
  onToggleExpand?: () => void;
}

const cellStyle: Record<string, React.CSSProperties> = {
  cell: {
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    minHeight: '120px',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    padding: '8px 10px',
    borderBottom: '1px solid var(--color-gray-100)',
    cursor: 'pointer',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dayName: {
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    color: 'var(--color-gray-600)',
  },
  dayNumber: {
    fontSize: '18px',
    fontWeight: 700,
    color: 'var(--color-gray-900)',
  },
  workoutList: {
    padding: '6px 8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    flex: 1,
  },
  workoutItem: {
    padding: '4px 6px',
    borderRadius: 'var(--radius-sm)',
    fontSize: '12px',
    lineHeight: 1.4,
  },
  workoutType: {
    fontWeight: 600,
    fontSize: '11px',
    textTransform: 'uppercase' as const,
  },
  metaRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    marginTop: '2px',
  },
  checkbox: {
    width: '14px',
    height: '14px',
    cursor: 'pointer',
    accentColor: 'var(--color-green)',
  } as React.CSSProperties,
  skipButton: {
    fontSize: '10px',
    color: 'var(--color-gray-400)',
    cursor: 'pointer',
    background: 'none',
    border: 'none',
    textDecoration: 'underline',
    padding: 0,
  },
  expanded: {
    padding: '8px 10px',
    borderTop: '1px solid var(--color-gray-100)',
    fontSize: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  spinner: {
    fontSize: '10px',
    color: 'var(--color-primary)',
    marginLeft: '4px',
  },
  error: {
    fontSize: '10px',
    color: '#dc2626',
    marginTop: '2px',
  },
  freeFormTitle: {
    fontWeight: 600,
    fontSize: '11px',
    color: 'var(--color-gray-600)',
    marginTop: '4px',
  },
  chevron: {
    fontSize: '12px',
    color: 'var(--color-gray-400)',
    transition: 'transform 0.2s',
  } as React.CSSProperties,
};

export function DayCell({
  dayName,
  date,
  workouts,
  freeFormLogs = [],
  onWorkoutLogged,
  expanded = false,
  onToggleExpand,
}: DayCellProps) {
  const [loggingIds, setLoggingIds] = useState<Set<string>>(new Set());
  const [errorIds, setErrorIds] = useState<Set<string>>(new Set());
  const navigate = useNavigate();

  const dateStr = format(date, 'yyyy-MM-dd');

  const handleQuickDone = useCallback(
    async (workout: Workout) => {
      setLoggingIds((prev) => new Set(prev).add(workout.id));
      setErrorIds((prev) => {
        const next = new Set(prev);
        next.delete(workout.id);
        return next;
      });
      try {
        await api.post('/workouts', {
          planWorkoutId: workout.id,
          date: dateStr,
          distanceKm: Number(workout.distanceKm) || 0,
          durationMinutes: workout.durationMinutes || 0,
        });
        setLoggingIds((prev) => {
          const next = new Set(prev);
          next.delete(workout.id);
          return next;
        });
        onWorkoutLogged?.();
      } catch {
        setLoggingIds((prev) => {
          const next = new Set(prev);
          next.delete(workout.id);
          return next;
        });
        setErrorIds((prev) => new Set(prev).add(workout.id));
      }
    },
    [dateStr, onWorkoutLogged],
  );

  const handleSkip = useCallback(
    async (workout: Workout) => {
      setLoggingIds((prev) => new Set(prev).add(workout.id));
      try {
        await api.post('/workouts', {
          planWorkoutId: workout.id,
          date: dateStr,
          distanceKm: 0,
          durationMinutes: 0,
          skipped: true,
        });
        setLoggingIds((prev) => {
          const next = new Set(prev);
          next.delete(workout.id);
          return next;
        });
        onWorkoutLogged?.();
      } catch {
        setLoggingIds((prev) => {
          const next = new Set(prev);
          next.delete(workout.id);
          return next;
        });
      }
    },
    [dateStr, onWorkoutLogged],
  );

  const allFreeForm = freeFormLogs.length > 0;

  return (
    <div style={cellStyle.cell}>
      <div style={cellStyle.header} onClick={onToggleExpand} role="button" tabIndex={0}>
        <div>
          <div style={cellStyle.dayName}>{dayName}</div>
          <div style={cellStyle.dayNumber}>{format(date, 'd')}</div>
        </div>
        <span
          style={{
            ...cellStyle.chevron,
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
          }}
        >
          ▼
        </span>
      </div>

      <div style={cellStyle.workoutList}>
        {workouts.map((workout) => {
          const isLogged = workout.status === 'logged';
          const isSkipped = String(workout.actual?.distanceKm) === '0' && workout.actual?.durationMinutes === 0;
          const isLogging = loggingIds.has(workout.id);
          const hasError = errorIds.has(workout.id);

          return (
            <div
              key={workout.id}
              style={{
                ...cellStyle.workoutItem,
                background: isLogged
                  ? 'var(--color-green-light)'
                  : 'var(--color-gray-100)',
                textDecoration: isSkipped ? 'line-through' : 'none',
                color: isSkipped ? 'var(--color-gray-400)' : undefined,
              }}
            >
              <div style={cellStyle.workoutType}>
                {/* Inline Done checkbox (D-41) for planned workouts */}
                {!isLogged && (
                  <input
                    type="checkbox"
                    style={cellStyle.checkbox}
                    checked={false}
                    onChange={() => handleQuickDone(workout)}
                    disabled={isLogging}
                    title="Mark as done"
                  />
                )}{' '}
                {workout.workoutType}
                {isLogging && <span style={cellStyle.spinner}>logging...</span>}
                {hasError && <span style={cellStyle.error}>error</span>}
              </div>

              <div
                style={{
                  ...cellStyle.metaRow,
                  color: isLogged || isSkipped ? 'var(--color-green)' : 'var(--color-gray-400)',
                }}
              >
                <span>{workout.description}</span>
                {workout.distanceKm && <span>{workout.distanceKm} km</span>}
                {workout.durationMinutes && <span>{workout.durationMinutes} min</span>}
              </div>

              {/* Show actual values when logged */}
              {isLogged && workout.actual && (
                <div style={{ ...cellStyle.metaRow, color: 'var(--color-green)', fontSize: '11px' }}>
                  ✓ {workout.actual.distanceKm} km / {workout.actual.durationMinutes} min
                </div>
              )}

              {/* Skip button for planned workouts (D-41) */}
              {!isLogged && !isSkipped && (
                <button
                  style={cellStyle.skipButton}
                  onClick={() => handleSkip(workout)}
                  disabled={isLogging}
                >
                  Skip
                </button>
              )}
            </div>
          );
        })}

        {allFreeForm && (
          <div style={cellStyle.freeFormTitle}>Free-form logs</div>
        )}

        {freeFormLogs.map((log) => (
          <div
            key={log.id}
            style={{
              ...cellStyle.workoutItem,
              background: 'var(--color-green-light)',
            }}
          >
            <div style={{ color: 'var(--color-green)', fontSize: '11px' }}>
              ✓ {log.distanceKm} km / {log.durationMinutes} min
            </div>
          </div>
        ))}

        {workouts.length === 0 && freeFormLogs.length === 0 && (
          <div style={{ fontSize: '11px', color: 'var(--color-gray-400)', padding: '4px 0' }}>
            Rest day
          </div>
        )}
      </div>

      {/* Expanded detail view (D-42) */}
      {expanded && (
        <div style={cellStyle.expanded}>
          {workouts.map((w) => (
            <div key={w.id}>
              <strong>{w.workoutType}:</strong> {w.description}
              {w.distanceKm && <div>Distance: {w.distanceKm} km</div>}
              {w.durationMinutes && <div>Duration: {w.durationMinutes} min</div>}
              {w.paceTarget && <div>Pace target: {w.paceTarget}</div>}
              {w.actual && (
                <div style={{ color: 'var(--color-green)' }}>
                  Actual: {w.actual.distanceKm} km / {w.actual.durationMinutes} min
                  {w.actual.perceivedEffort && ` | Effort: ${w.actual.perceivedEffort}/10`}
                  {w.actual.notes && ` | ${w.actual.notes}`}
                </div>
              )}
              <a
                href={`/log/${w.id}`}
                style={{ color: 'var(--color-primary)', fontSize: '11px' }}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(`/log/${w.id}`);
                }}
              >
                View Details →
              </a>
            </div>
          ))}
          {freeFormLogs.map((log) => (
            <div key={log.id}>
              <div style={{ color: 'var(--color-green)' }}>
                Free-form: {log.distanceKm} km / {log.durationMinutes} min
              </div>
            </div>
          ))}
          <a
            href={`/log?date=${dateStr}`}
            style={{
              color: 'var(--color-primary)',
              fontSize: '11px',
              fontWeight: 600,
            }}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/log?date=${dateStr}`);
            }}
          >
            + Log Workout
          </a>
        </div>
      )}
    </div>
  );
}
