import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { FreeFormLog, SafetyLock, ScheduledWorkout } from '../types/training';
import { formatCalendarDate, formatWorkoutType } from '../utils/training';
import { PrescriptionSummary } from './PrescriptionSummary';

interface DayCellProps {
  dayName: string;
  date: string;
  workouts: ScheduledWorkout[];
  activeSafetyLock?: SafetyLock | null;
  freeFormLogs?: FreeFormLog[];
  expanded?: boolean;
  onToggleExpand?: () => void;
  isToday?: boolean;
}

const styles: Record<string, CSSProperties> = {
  cell: {
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    background: 'var(--color-white)',
    minWidth: 0,
    minHeight: '148px',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    boxShadow: 'var(--shadow-sm)',
  },
  today: {
    borderColor: 'var(--color-primary)',
    boxShadow: 'inset 0 0 0 1px var(--color-primary), var(--shadow-md)',
  },
  header: {
    width: '100%',
    minHeight: '58px',
    padding: '12px 12px 10px',
    border: 0,
    borderBottom: '1px solid var(--color-gray-100)',
    background: 'transparent',
    color: 'inherit',
    font: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '6px',
  },
  dayName: {
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    color: 'var(--color-gray-500)',
  },
  dayNumber: {
    fontSize: '22px',
    lineHeight: 1.2,
    fontWeight: 600,
    color: 'var(--color-gray-900)',
    fontFamily: 'var(--font-mono)',
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '-0.03em',
  },
  todayLabel: {
    color: 'var(--color-primary)',
    fontSize: '10px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  detailsLabel: {
    color: 'var(--color-gray-500)',
    fontSize: '11px',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  workoutList: {
    padding: '8px',
    display: 'flex',
    flexDirection: 'column',
    gap: '7px',
    flex: 1,
  },
  workoutItem: {
    padding: '7px',
    borderRadius: 'var(--radius-sm)',
    fontSize: '12px',
    lineHeight: 1.4,
    minWidth: 0,
  },
  planned: {
    background: 'var(--color-gray-100)',
    color: 'var(--color-gray-900)',
  },
  completed: {
    background: 'var(--color-green-light)',
    color: 'var(--color-green)',
  },
  partial: {
    background: 'var(--color-amber-light)',
    color: 'var(--color-amber)',
  },
  skipped: {
    background: 'var(--color-gray-100)',
    color: 'var(--color-gray-600)',
  },
  rest: {
    padding: '4px 2px',
    color: 'var(--color-gray-400)',
    background: 'transparent',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '3px 6px',
    marginBottom: '4px',
  },
  workoutType: {
    fontWeight: 700,
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.02em',
  },
  status: {
    fontSize: '10px',
    lineHeight: 1.3,
    fontWeight: 700,
  },
  meta: {
    color: 'inherit',
    fontSize: '11px',
    lineHeight: 1.45,
  },
  actual: {
    marginTop: '5px',
    paddingTop: '5px',
    borderTop: '1px solid currentColor',
    fontSize: '11px',
    lineHeight: 1.45,
  },
  safetyText: {
    color: 'var(--color-red)',
    fontWeight: 600,
  },
  clearedSafetyText: {
    color: 'var(--color-gray-600)',
    fontWeight: 600,
  },
  logLink: {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: '32px',
    marginTop: '7px',
    color: 'var(--color-primary)',
    fontSize: '11px',
    lineHeight: 1.4,
    fontWeight: 650,
    textUnderlineOffset: '3px',
  },
  freeFormLog: {
    background: 'var(--color-gray-50)',
    border: '1px solid var(--color-gray-200)',
    color: 'var(--color-gray-800)',
  },
  freeFormType: {
    fontWeight: 600,
    fontSize: '11px',
    color: 'var(--color-primary)',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    marginBottom: '2px',
  },
  freeFormTitle: {
    fontWeight: 600,
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--color-gray-400)',
    padding: '2px 2px 0',
  },
  expanded: {
    padding: '10px',
    borderTop: '1px solid var(--color-gray-100)',
    background: 'var(--color-gray-50)',
    fontSize: '12px',
    lineHeight: 1.5,
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  expandedWorkout: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0,
  },
  expandedLabel: {
    color: 'var(--color-gray-600)',
    fontSize: '11px',
    fontWeight: 600,
  },
  freeFormLink: {
    color: 'var(--color-primary)',
    fontSize: '11px',
    lineHeight: 1.4,
    fontWeight: 650,
    minHeight: '32px',
    display: 'inline-flex',
    alignItems: 'center',
    textUnderlineOffset: '3px',
  },
};

function outcomeLabel(workout: ScheduledWorkout): string {
  if (workout.status === 'skipped' || workout.outcome === 'skipped') return 'Skipped';
  if (workout.outcome === 'partial') return 'Partial';
  if (workout.outcome === 'completed') return 'Completed';
  if (workout.status === 'logged') return 'Logged';
  return 'Planned';
}

function workoutTone(workout: ScheduledWorkout): CSSProperties {
  if (workout.status === 'skipped' || workout.outcome === 'skipped') return styles.skipped;
  if (workout.outcome === 'partial') return styles.partial;
  if (workout.status === 'logged') return styles.completed;
  return styles.planned;
}

export function DayCell({
  dayName,
  date,
  workouts,
  activeSafetyLock = null,
  freeFormLogs = [],
  expanded = false,
  onToggleExpand,
  isToday = false,
}: DayCellProps) {
  const detailsId = `day-details-${date}`;
  const dateNumber = date.slice(8, 10);
  const fullDate = formatCalendarDate(date);
  const hasDetails =
    freeFormLogs.length > 0 || workouts.some((workout) => workout.workoutType !== 'rest');

  const headerContent = (
    <span>
      <span style={{ ...styles.dayName, display: 'block' }}>
        {dayName}{isToday && <span style={styles.todayLabel}> · Today</span>}
      </span>
      <time className="cadence-day-number" style={styles.dayNumber} dateTime={date}>{Number(dateNumber)}</time>
    </span>
  );

  return (
    <div
      className={`cadence-day${isToday ? ' is-today' : ''}`}
      style={{ ...styles.cell, ...(isToday ? styles.today : {}) }}
      role="listitem"
      aria-label={`${dayName}, ${fullDate}${isToday ? ', today' : ''}`}
    >
      {hasDetails ? (
        <button
          type="button"
          className="cadence-day-header"
          style={styles.header}
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${dayName}, ${fullDate}`}
        >
          {headerContent}
          <span style={styles.detailsLabel}>{expanded ? 'Hide' : 'Details'}</span>
        </button>
      ) : (
        <div className="cadence-day-header" style={{ ...styles.header, cursor: 'default' }}>{headerContent}</div>
      )}

      <div className="cadence-day-body" style={styles.workoutList}>
        {workouts.map((workout) => {
          const isRest = workout.workoutType === 'rest';
          const isPlannedSession = workout.status === 'planned' && !isRest;
          const plannedMinutes = workout.plannedDurationMinutes
            ?? workout.plannedDuration
            ?? workout.durationMinutes;
          const plannedDistance = workout.plannedDistanceKm ?? workout.distanceKm;
          const actual = workout.actual;
          const logDate = workout.scheduledDate ?? date;
          const isActiveLockSource = Boolean(
            actual && activeSafetyLock && actual.id === activeSafetyLock.sourceLogId,
          );

          if (isRest) {
            return (
              <div key={workout.id} style={{ ...styles.workoutItem, ...styles.rest }}>
                <span style={styles.workoutType}>Rest day</span>
              </div>
            );
          }

          return (
            <div key={workout.id} style={{ ...styles.workoutItem, ...workoutTone(workout) }}>
              <div style={styles.titleRow}>
                <span style={styles.workoutType}>{formatWorkoutType(workout.workoutType)}</span>
                <span style={styles.status}>{outcomeLabel(workout)}</span>
              </div>

              {workout.prescription ? (
                <PrescriptionSummary
                  prescription={workout.prescription}
                  plannedDurationMinutes={plannedMinutes}
                />
              ) : (
                <div style={styles.meta}>
                  {workout.description}
                  {(plannedDistance || plannedMinutes) && (
                    <div>
                      {plannedDistance && `${plannedDistance} km`}
                      {plannedDistance && plannedMinutes ? ' · ' : ''}
                      {plannedMinutes ? `${plannedMinutes} min` : ''}
                    </div>
                  )}
                </div>
              )}

              {actual && workout.outcome !== 'skipped' && (
                <div style={styles.actual}>
                  Actual: {actual.distanceKm !== null ? `${actual.distanceKm} km · ` : ''}{actual.durationMinutes} min
                  {actual.perceivedEffort !== null && ` · RPE ${actual.perceivedEffort}/10`}
                  {(actual.painFlag || actual.illnessFlag) && (
                    <div style={isActiveLockSource ? styles.safetyText : styles.clearedSafetyText}>
                      {actual.painFlag ? 'Pain reported' : ''}
                      {actual.painFlag && actual.illnessFlag ? ' · ' : ''}
                      {actual.illnessFlag ? 'Illness reported' : ''}
                      {` · ${isActiveLockSource ? 'safety lock active' : 'lock cleared'}`}
                    </div>
                  )}
                </div>
              )}

              {workout.outcome === 'skipped' && (
                <div style={styles.meta}>
                  {workout.checkIn.skipReason ? `Reason: ${workout.checkIn.skipReason}` : 'No run metrics logged.'}
                </div>
              )}

              {isPlannedSession && (
                <Link
                  to={`/log/${workout.id}?date=${logDate}`}
                  className="cadence-operate-focus"
                  style={styles.logLink}
                  aria-label={`Log ${formatWorkoutType(workout.workoutType)} for ${fullDate}`}
                >
                  Log outcome
                </Link>
              )}
            </div>
          );
        })}

        {freeFormLogs.length > 0 && <div style={styles.freeFormTitle}>Free-form logs</div>}
        {freeFormLogs.map((log) => (
          <div key={log.id} style={{ ...styles.workoutItem, ...styles.freeFormLog }}>
            <div style={styles.freeFormType}>Free-form</div>
            <div className="cadence-num">{log.distanceKm} km · {log.durationMinutes} min</div>
          </div>
        ))}

        {workouts.length === 0 && freeFormLogs.length === 0 && (
          <div style={{ ...styles.workoutItem, ...styles.rest }}>Rest day</div>
        )}
      </div>

      {expanded && (
        <div id={detailsId} className="cadence-day-details" style={styles.expanded}>
          {workouts.map((workout) => (
            <div key={workout.id} style={styles.expandedWorkout}>
              <strong>{formatWorkoutType(workout.workoutType)}</strong>
              {workout.description && workout.workoutType !== 'rest' && <span>{workout.description}</span>}
              {workout.prescription && (
                <PrescriptionSummary
                  prescription={workout.prescription}
                  plannedDurationMinutes={workout.plannedDurationMinutes}
                />
              )}
              {workout.paceTarget && <span>Pace target: {workout.paceTarget}</span>}
              {workout.actual && (
                <div>
                  <span style={styles.expandedLabel}>Outcome: </span>{outcomeLabel(workout)}
                  {workout.outcome !== 'skipped' && (
                    <div>
                      {workout.actual.distanceKm !== null && `${workout.actual.distanceKm} km · `}
                      {workout.actual.durationMinutes} min
                      {workout.checkIn.perceivedEffort !== null && ` · RPE ${workout.checkIn.perceivedEffort}/10`}
                      {workout.checkIn.soreness !== null && ` · Soreness ${workout.checkIn.soreness}/10`}
                    </div>
                  )}
                  {workout.actual.notes && <div>{workout.actual.notes}</div>}
                </div>
              )}
            </div>
          ))}
          {freeFormLogs.map((log) => (
            <div key={log.id}>
              <strong>Free-form:</strong> {log.distanceKm} km · {log.durationMinutes} min
              {log.notes ? ` · ${log.notes}` : ''}
            </div>
          ))}
          <Link to={`/log?date=${date}`} style={styles.freeFormLink}>
            Log a free-form workout
          </Link>
        </div>
      )}
    </div>
  );
}
