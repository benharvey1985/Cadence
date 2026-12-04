import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { WeekPicker } from '../components/WeekPicker';
import { CalendarGrid } from '../components/CalendarGrid';
import { RecommendationCard } from '../components/RecommendationCard';
import { SafetyLockBanner } from '../components/SafetyLockBanner';
import { api } from '../api/client';
import {
  Card,
  EmptyState,
  PageHeader,
  primaryActionStyle,
  secondaryActionStyle,
} from '../components/ui';
import type { WeeklyData } from '../types/training';
import {
  BEGINNER_GENERATOR_VERSION,
  addUtcDays,
  formatCalendarDate,
  getErrorMessage,
  getUtcWeekStart,
  getUtcWeekStartForDate,
} from '../utils/training';

const styles: Record<string, CSSProperties> = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  link: {
    color: 'var(--color-primary)',
    fontSize: '13px',
    fontWeight: 600,
    textUnderlineOffset: '3px',
  },
  planSummary: {
    padding: '18px 20px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  term: {
    color: 'var(--color-gray-500)',
    fontSize: '11px',
    lineHeight: 1.4,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    marginBottom: '4px',
  },
  value: {
    color: 'var(--color-gray-900)',
    fontSize: '14px',
    lineHeight: 1.45,
    fontWeight: 600,
    overflowWrap: 'anywhere',
  },
  safe: {
    color: 'var(--color-green)',
  },
  unsafe: {
    color: 'var(--color-red)',
  },
  loading: {
    padding: '22px',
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
    padding: '14px 16px',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-red-light)',
    color: 'var(--color-red)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  retry: {
    minHeight: '36px',
    marginTop: '10px',
    padding: '7px 12px',
    border: '1px solid var(--color-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-red)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  schedule: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
};

export default function WeeklyView() {
  const [currentWeekStart, setCurrentWeekStart] = useState(() => getUtcWeekStart());
  const [weeklyData, setWeeklyData] = useState<WeeklyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [recommendationRefreshKey, setRecommendationRefreshKey] = useState(0);
  const latestRequest = useRef(0);

  const fetchWeeklyData = useCallback(async (weekStart: string, background = false) => {
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await api.get<WeeklyData>(`/workouts/weekly?date=${weekStart}`);
      if (latestRequest.current === requestId) setWeeklyData(response.data);
    } catch (caught: unknown) {
      if (latestRequest.current === requestId) {
        setError(getErrorMessage(caught, 'Your week could not be loaded. Try again.'));
      }
    } finally {
      if (!background && latestRequest.current === requestId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchWeeklyData(currentWeekStart);
  }, [currentWeekStart, fetchWeeklyData]);

  const handlePrevWeek = useCallback(() => {
    setCurrentWeekStart((previous) => addUtcDays(previous, -7));
    setExpandedDay(null);
  }, []);

  const handleNextWeek = useCallback(() => {
    setCurrentWeekStart((previous) => addUtcDays(previous, 7));
    setExpandedDay(null);
  }, []);

  const handleToggleExpand = useCallback((dayDate: string) => {
    setExpandedDay((previous) => (previous === dayDate ? null : dayDate));
  }, []);

  const activePlan = weeklyData?.activePlan ?? null;
  const activeSafetyLock = weeklyData?.activeSafetyLock ?? null;
  const isBeginnerPlan = activePlan?.generatorVersion === BEGINNER_GENERATOR_VERSION
    && typeof activePlan.currentStage === 'number'
    && Array.isArray(activePlan.rulesSnapshot?.stages);
  const stageCount = activePlan?.rulesSnapshot?.stages.length ?? 9;
  const scheduleVersion = activePlan?.scheduleVersion ?? activePlan?.version;
  const weekPickerDate = new Date(`${currentWeekStart}T12:00:00`);
  const weekEnd = addUtcDays(currentWeekStart, 6);
  // The weekly endpoint can return the plan's sessions even when they fall
  // outside the requested week, so scope them to the dates shown.
  const weekHasSessions = Boolean(
    weeklyData?.days.some((day) => {
      if (day.workoutType === 'rest') return false;
      const date = day.scheduledDate ?? addUtcDays(currentWeekStart, day.dayIndex);
      return date >= currentWeekStart && date <= weekEnd;
    }),
  );
  const weekHasFreeForm = Boolean(weeklyData && weeklyData.freeFormDays.length > 0);
  const showSchedule = !weeklyData || Boolean(activePlan) || weekHasFreeForm;
  // A plan that starts next Sunday leaves the current week as seven empty rest
  // cards. Point at the first real week instead of rendering that grid.
  const planStartsLater = Boolean(
    activePlan && !weekHasSessions && currentWeekStart < getUtcWeekStartForDate(activePlan.startDate),
  );
  const showGrid = Boolean(weeklyData) && (weekHasSessions || weekHasFreeForm);

  return (
    <div style={styles.page}>
      <PageHeader
        eyebrow="Training week"
        title={activePlan?.name ?? 'Weekly training'}
        description={
          planStartsLater
            ? `Before week 1 — the plan starts ${formatCalendarDate(activePlan!.startDate)}.`
            : weeklyData?.weekNumber
              ? `Week ${weeklyData.weekNumber}${weeklyData.phase ? ` · ${weeklyData.phase}` : ''}`
              : 'Review your schedule, log each outcome, and see what changes next.'
        }
        action={<Link to="/plans" style={secondaryActionStyle}>Plan settings</Link>}
      />

      {!loading && !error && !activePlan && (
        <Card>
          <EmptyState
            title="No active plan yet"
            description="Choose a training template and Cadence builds your week from it. You can still log free-form runs without one."
          >
            <Link to="/plans" style={primaryActionStyle}>Choose a plan</Link>
            <Link to="/log" style={secondaryActionStyle}>Log a workout</Link>
          </EmptyState>
        </Card>
      )}

      {!loading && !error && activePlan && (
        <section style={styles.planSummary} aria-label="Current plan state">
          <dl className="cadence-week-summary">
            <div>
              <dt style={styles.term}>Current stage</dt>
              <dd style={styles.value}>
                {isBeginnerPlan ? `Stage ${(activePlan.currentStage ?? 0) + 1} of ${stageCount}` : 'Distance plan'}
              </dd>
            </div>
            <div>
              <dt style={styles.term}>Schedule version</dt>
              <dd style={styles.value}>{scheduleVersion !== undefined ? `v${scheduleVersion}` : '—'}</dd>
            </div>
            <div>
              <dt style={styles.term}>Generator</dt>
              <dd style={styles.value}>{activePlan.generatorVersion}</dd>
            </div>
            <div>
              <dt style={styles.term}>Safety state</dt>
              <dd style={{ ...styles.value, ...(activeSafetyLock ? styles.unsafe : styles.safe) }}>
                {activeSafetyLock ? 'Safety lock active' : 'No active safety lock'}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {!loading && !error && activePlan && activeSafetyLock && (
        <SafetyLockBanner
          planId={activePlan.id}
          lock={activeSafetyLock}
          onCleared={async () => {
            await fetchWeeklyData(currentWeekStart, true);
            setRecommendationRefreshKey((current) => current + 1);
          }}
        />
      )}

      {showSchedule && (
        <WeekPicker
          weekStart={weekPickerDate}
          onPrevWeek={handlePrevWeek}
          onNextWeek={handleNextWeek}
        />
      )}

      {loading && (
        <div style={styles.loading} aria-busy="true" role="status">
          <span className="cadence-operate-skeleton" style={{ ...styles.skeleton, width: '180px', height: '20px', marginBottom: '20px' }} />
          <span className="cadence-operate-skeleton" style={{ ...styles.skeleton, width: '100%', height: '110px' }} />
          <span style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0, 0, 0, 0)' }}>
            Loading your weekly schedule
          </span>
        </div>
      )}

      {error && (
        <div style={styles.error} role="alert">
          {error} Check your connection, then try again.
          <button
            type="button"
            className="cadence-operate-focus"
            style={styles.retry}
            onClick={() => void fetchWeeklyData(currentWeekStart)}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && weeklyData && showSchedule && (
        <div style={styles.schedule}>
          {activePlan && !showGrid && (
            <Card>
              {planStartsLater ? (
                <EmptyState
                  title="This week is before your plan"
                  description={`${activePlan.name} starts on ${formatCalendarDate(activePlan.startDate)}. Jump to that week to see your sessions.`}
                >
                  <button
                    type="button"
                    style={primaryActionStyle}
                    onClick={() => setCurrentWeekStart(getUtcWeekStartForDate(activePlan.startDate))}
                  >
                    Go to week 1
                  </button>
                  <Link to="/log" style={secondaryActionStyle}>Log a workout</Link>
                </EmptyState>
              ) : (
                <EmptyState
                  title="No sessions scheduled this week"
                  description="This week is outside the current plan schedule. Free-form workout logging is still available."
                >
                  <Link to="/log" style={secondaryActionStyle}>Log a workout</Link>
                </EmptyState>
              )}
            </Card>
          )}
          {showGrid && (
            <CalendarGrid
              days={weeklyData.days}
              weekStart={currentWeekStart}
              activeSafetyLock={activeSafetyLock}
              expandedDay={expandedDay}
              onToggleExpand={handleToggleExpand}
              freeFormDays={weeklyData.freeFormDays}
            />
          )}
          {isBeginnerPlan && activePlan && !planStartsLater && (
            <RecommendationCard
              key={recommendationRefreshKey}
              planId={activePlan.id}
              stageCount={stageCount}
              onApplied={() => fetchWeeklyData(currentWeekStart, true)}
            />
          )}
        </div>
      )}
    </div>
  );
}
