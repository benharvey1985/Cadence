import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { WeekPicker } from '../components/WeekPicker';
import { CalendarGrid } from '../components/CalendarGrid';
import { RecommendationCard } from '../components/RecommendationCard';
import { SafetyLockBanner } from '../components/SafetyLockBanner';
import { api } from '../api/client';
import type { WeeklyData } from '../types/training';
import {
  BEGINNER_GENERATOR_VERSION,
  addUtcDays,
  formatCalendarDate,
  getErrorMessage,
  getUtcWeekStart,
} from '../utils/training';

const styles: Record<string, CSSProperties> = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px 20px',
  },
  title: {
    fontSize: '24px',
    lineHeight: 1.25,
    fontWeight: 700,
    letterSpacing: '-0.02em',
    color: 'var(--color-gray-900)',
    marginBottom: '4px',
  },
  subtitle: {
    color: 'var(--color-gray-600)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  link: {
    color: 'var(--color-primary)',
    fontSize: '13px',
    fontWeight: 600,
    textUnderlineOffset: '3px',
  },
  planSummary: {
    padding: '14px 16px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  term: {
    color: 'var(--color-gray-600)',
    fontSize: '11px',
    lineHeight: 1.4,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    marginBottom: '3px',
  },
  value: {
    color: 'var(--color-gray-900)',
    fontSize: '13px',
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
  empty: {
    padding: '16px 18px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
  },
  emptyHeading: {
    color: 'var(--color-gray-900)',
    fontSize: '15px',
    lineHeight: 1.4,
    fontWeight: 650,
    marginBottom: '4px',
  },
  emptyText: {
    color: 'var(--color-gray-600)',
    fontSize: '13px',
    lineHeight: 1.5,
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

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.title}>{activePlan?.name ?? 'Weekly training'}</h1>
          <p style={styles.subtitle}>
            {weeklyData?.weekNumber
              ? `Week ${weeklyData.weekNumber}${weeklyData.phase ? ` · ${weeklyData.phase}` : ''} · ${formatCalendarDate(currentWeekStart)}–${formatCalendarDate(addUtcDays(currentWeekStart, 6))}`
              : 'Review your schedule, log each outcome, and see what changes next.'}
          </p>
        </div>
        <Link to="/plans" style={styles.link}>Plan settings</Link>
      </header>

      {!loading && !error && !activePlan && (
        <section style={styles.empty}>
          <h2 style={styles.emptyHeading}>No active plan yet</h2>
          <p style={styles.emptyText}>
            Choose a training template to build your week. You can still log free-form runs here.
          </p>
          <Link to="/plans" style={{ ...styles.link, display: 'inline-block', marginTop: '8px' }}>
            Choose a plan
          </Link>
        </section>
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

      <WeekPicker
        weekStart={weekPickerDate}
        onPrevWeek={handlePrevWeek}
        onNextWeek={handleNextWeek}
      />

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

      {!loading && !error && weeklyData && (
        <div style={styles.schedule}>
          {weeklyData.days.length === 0 && (
            <section style={styles.empty}>
              <h2 style={styles.emptyHeading}>No sessions scheduled this week</h2>
              <p style={styles.emptyText}>
                This week is outside the current plan schedule. Free-form workout logging is still available.
              </p>
            </section>
          )}
          <CalendarGrid
            days={weeklyData.days}
            weekStart={currentWeekStart}
            activeSafetyLock={activeSafetyLock}
            expandedDay={expandedDay}
            onToggleExpand={handleToggleExpand}
            freeFormDays={weeklyData.freeFormDays}
          />
          {isBeginnerPlan && activePlan && (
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
