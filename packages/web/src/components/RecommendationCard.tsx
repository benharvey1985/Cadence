import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { FutureWorkoutDiff, Recommendation } from '../types/training';
import {
  explainBlocker,
  explainReason,
  formatCalendarDate,
  formatWorkoutType,
  getErrorMessage,
  getErrorStatus,
  getUtcDateString,
  getWorkoutMinutes,
} from '../utils/training';

interface RecommendationCardProps {
  planId: string;
  stageCount: number;
  onApplied: () => void | Promise<void>;
}

const ACTION_COPY: Record<Recommendation['action'], { title: string; description: string }> = {
  progress: {
    title: 'Ready to progress',
    description: 'Your recent check-ins support moving to the next stage.',
  },
  repeat: {
    title: 'Repeat this stage',
    description: 'Stay at the current stage for another week before adding difficulty.',
  },
  reduce: {
    title: 'Reduce the training load',
    description: 'Move back one stage so the next week is easier.',
  },
  hold: {
    title: 'Hold your current stage',
    description: 'Three current-stage sessions are needed before the next adjustment. Keep the current schedule while those outcomes are logged.',
  },
  stop: {
    title: 'Pause plan changes',
    description: 'Review the safety concern before the plan can adapt.',
  },
};

const styles: Record<string, React.CSSProperties> = {
  card: {
    padding: '22px 24px',
    background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px 16px',
    marginBottom: '14px',
  },
  heading: {
    fontSize: '18px',
    lineHeight: 1.35,
    fontWeight: 650,
    color: 'var(--color-gray-900)',
    marginBottom: '4px',
  },
  meta: {
    color: 'var(--color-gray-600)',
    fontSize: '12px',
    lineHeight: 1.5,
    fontVariantNumeric: 'tabular-nums',
  },
  badge: {
    padding: '4px 9px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-primary-light)',
    color: 'var(--color-blue-900)',
    fontSize: '11px',
    fontWeight: 700,
  },
  transition: {
    display: 'flex',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: '6px 10px',
    padding: '12px 0',
    borderTop: '1px solid var(--color-gray-100)',
    borderBottom: '1px solid var(--color-gray-100)',
    color: 'var(--color-gray-900)',
    fontSize: '15px',
    fontWeight: 600,
  },
  transitionLabel: {
    color: 'var(--color-gray-600)',
    fontSize: '12px',
    fontWeight: 500,
  },
  section: {
    marginTop: '16px',
  },
  sectionHeading: {
    color: 'var(--color-gray-900)',
    fontSize: '13px',
    lineHeight: 1.4,
    fontWeight: 650,
    marginBottom: '6px',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    paddingLeft: '18px',
    color: 'var(--color-gray-800)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  blockerList: {
    color: 'var(--color-red)',
  },
  count: {
    color: 'var(--color-gray-900)',
    fontSize: '14px',
    fontWeight: 600,
    marginBottom: '5px',
    fontVariantNumeric: 'tabular-nums',
  },
  summary: {
    color: 'var(--color-gray-600)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  details: {
    marginTop: '10px',
    color: 'var(--color-gray-800)',
    fontSize: '12px',
  },
  detailsSummary: {
    width: 'fit-content',
    color: 'var(--color-primary)',
    fontWeight: 600,
    cursor: 'pointer',
    textUnderlineOffset: '3px',
  },
  sessionList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    marginTop: '10px',
    paddingLeft: '18px',
    lineHeight: 1.5,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px 14px',
    marginTop: '18px',
  },
  apply: {
    minHeight: '40px',
    padding: '9px 16px',
    border: '1px solid var(--color-primary)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-primary)',
    color: 'var(--color-white)',
    fontSize: '13px',
    fontWeight: 650,
    cursor: 'pointer',
  },
  retry: {
    minHeight: '36px',
    padding: '7px 12px',
    border: '1px solid var(--color-gray-300)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-800)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  notice: {
    marginTop: '14px',
    padding: '10px 12px',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-gray-300)',
    background: 'var(--color-gray-50)',
    color: 'var(--color-gray-800)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  error: {
    marginTop: '14px',
    padding: '10px 12px',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-border-red)',
    background: 'var(--color-red-light)',
    color: 'var(--color-red)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  skeleton: {
    height: '14px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-gray-200)',
    animation: 'cadence-operate-pulse 1.4s ease-in-out infinite',
  },
};

function describeDiff(entry: FutureWorkoutDiff): string {
  const before = getWorkoutMinutes(entry.current);
  const after = getWorkoutMinutes(entry.proposed);
  const duration = before !== null || after !== null
    ? ` · ${before ?? '—'} → ${after ?? '—'} min`
    : '';
  return `${formatWorkoutType(entry.proposed.workoutType)}${duration}`;
}

function summarizeChanges(changes: FutureWorkoutDiff[]): string[] {
  const weeks = [...new Set(changes.map((entry) => entry.weekNumber))].sort((a, b) => a - b);
  return weeks.map((week) => {
    const sessions = changes.filter((entry) => entry.weekNumber === week);
    const descriptions = [...new Set(sessions.map(describeDiff))];
    return `Week ${week}: ${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} · ${descriptions.join('; ')}`;
  });
}

export function RecommendationCard({ planId, stageCount, onApplied }: RecommendationCardProps) {
  const [asOfDate, setAsOfDate] = useState(() => getUtcDateString());
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadRecommendation = useCallback(() => {
    setAsOfDate(getUtcDateString());
    setRefreshKey((current) => current + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    api.get<Recommendation>(`/plans/${planId}/recommendation?asOf=${asOfDate}`)
      .then((response) => {
        if (!cancelled) setRecommendation(response.data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(getErrorMessage(error, 'The recommendation could not be loaded.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [planId, asOfDate, refreshKey]);

  async function handleApply() {
    if (!recommendation?.canApply || applying) return;

    setApplying(true);
    setApplyError(null);
    setNotice(null);
    try {
      await api.post(`/plans/${planId}/recommendation/apply`, {
        expectedScheduleVersion: recommendation.expectedScheduleVersion,
        previewFingerprint: recommendation.previewFingerprint,
        asOfDate: recommendation.asOfDate,
      }, {
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      });
      await onApplied();
      setNotice('Recommendation applied. Your week and next recommendation have been refreshed.');
      loadRecommendation();
    } catch (error: unknown) {
      if (getErrorStatus(error) === 409) {
        setNotice(`${getErrorMessage(error, 'The recommendation changed before it could be applied.')} Review the refreshed preview before trying again.`);
        loadRecommendation();
      } else {
        setApplyError(getErrorMessage(error, 'The recommendation could not be applied. Try again.'));
      }
    } finally {
      setApplying(false);
    }
  }

  if (loading) {
    return (
      <section style={styles.card} aria-busy="true" aria-label="Loading recommendation" role="status">
        <span className="cadence-operate-skeleton" style={{ ...styles.skeleton, display: 'block', width: '190px', height: '20px', marginBottom: '18px' }} />
        <span className="cadence-operate-skeleton" style={{ ...styles.skeleton, display: 'block', width: '72%', marginBottom: '9px' }} />
        <span className="cadence-operate-skeleton" style={{ ...styles.skeleton, display: 'block', width: '88%' }} />
      </section>
    );
  }

  if (loadError || !recommendation) {
    return (
      <section style={styles.card} aria-labelledby="recommendation-error-heading">
        <h2 id="recommendation-error-heading" style={styles.heading}>Recommendation unavailable</h2>
        <p style={styles.summary}>
          {loadError ?? 'No recommendation is available yet.'} Your weekly schedule is still shown above.
        </p>
        <div style={{ marginTop: '14px' }}>
          <button type="button" className="cadence-operate-focus" style={styles.retry} onClick={loadRecommendation}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  const changedSessions = recommendation.futureWorkoutDiff.filter((entry) => entry.changed);
  const changeSummary = summarizeChanges(changedSessions);
  const sameStage = recommendation.currentStage === recommendation.proposedStage;
  const actionCopy = ACTION_COPY[recommendation.action];
  const actionableBlockers = recommendation.applyBlockers.filter(
    (blocker) => blocker !== 'ACTION_NOT_APPLICABLE',
  );

  return (
    <section style={styles.card} aria-labelledby="recommendation-heading">
      <div style={styles.header}>
        <div>
          <h2 id="recommendation-heading" style={styles.heading}>{actionCopy.title}</h2>
          <p style={styles.meta}>
            Preview for {formatCalendarDate(recommendation.asOfDate)} · Schedule v{recommendation.expectedScheduleVersion}
          </p>
        </div>
        <span style={styles.badge}>
          {recommendation.canApply
            ? 'Ready to apply'
            : actionableBlockers.length > 0 ? 'Apply blocked' : 'No schedule change'}
        </span>
      </div>

      <p style={{ ...styles.summary, color: 'var(--color-gray-800)' }}>{actionCopy.description}</p>

      <div style={styles.transition}>
        <span style={styles.transitionLabel}>Stage transition</span>
        <span>
          {sameStage
            ? `${recommendation.action === 'repeat' ? 'Repeat' : 'No stage change ·'} Stage ${recommendation.currentStage + 1} of ${stageCount}`
            : `Stage ${recommendation.currentStage + 1} → Stage ${recommendation.proposedStage + 1} of ${stageCount}`}
        </span>
      </div>

      <div style={styles.section}>
        <h3 style={styles.sectionHeading}>Why this recommendation</h3>
        <ul style={styles.list}>
          {recommendation.reasonCodes.map((reason) => <li key={reason}>{explainReason(reason)}</li>)}
        </ul>
      </div>

      {actionableBlockers.length > 0 && (
        <div style={styles.section}>
          <h3 style={styles.sectionHeading}>What needs attention</h3>
          <ul style={{ ...styles.list, ...styles.blockerList }}>
            {actionableBlockers.map((blocker) => <li key={blocker}>{explainBlocker(blocker)}</li>)}
          </ul>
        </div>
      )}

      <div style={styles.section}>
        <p style={styles.count}>
          {changedSessions.length} future {changedSessions.length === 1 ? 'session changes' : 'sessions change'}
        </p>
        {changeSummary.length > 0 ? (
          <>
            <p style={styles.summary}>{changeSummary.join(' · ')}</p>
            <details style={styles.details}>
              <summary style={styles.detailsSummary}>Show changed session dates</summary>
              <ul style={styles.sessionList}>
                {changedSessions.map((entry) => (
                  <li key={entry.id}>
                    <time dateTime={entry.scheduledDate}>{formatCalendarDate(entry.scheduledDate)}</time>
                    {' — '}{describeDiff(entry)}
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <p style={styles.summary}>No future session details change.</p>
        )}
      </div>

      {(applyError || notice) && (
        <p style={applyError ? styles.error : styles.notice} role={applyError ? 'alert' : 'status'}>
          {applyError ?? notice}
        </p>
      )}

      {recommendation.canApply && (
        <div style={styles.actions}>
          <button
            type="button"
            className="cadence-operate-focus"
            style={{ ...styles.apply, opacity: applying ? 0.6 : 1 }}
            onClick={handleApply}
            disabled={applying}
          >
            {applying ? 'Applying recommendation...' : 'Apply recommendation'}
          </button>
          <span style={styles.meta}>Only the future sessions listed above will change.</span>
        </div>
      )}
    </section>
  );
}
