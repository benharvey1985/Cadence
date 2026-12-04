import { useEffect, useId, useState, type CSSProperties, type FormEvent } from 'react';
import { api } from '../api/client';
import type { SafetyLock } from '../types/training';
import { formatCalendarDate, getErrorMessage } from '../utils/training';

interface SafetyLockBannerProps {
  planId: string;
  lock: SafetyLock;
  onCleared: () => void | Promise<void>;
}

const REASON_COPY: Record<string, string> = {
  pain: 'Pain was reported in a workout check-in.',
  illness: 'Illness was reported in a workout check-in.',
  injury: 'A workout was skipped because of injury.',
};

const styles: Record<string, CSSProperties> = {
  banner: {
    padding: '18px 20px',
    background: 'var(--color-red-light)',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-lg)',
    color: 'var(--color-red)',
  },
  headingRow: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px 16px',
    marginBottom: '8px',
  },
  heading: {
    fontSize: '17px',
    lineHeight: 1.35,
    fontWeight: 700,
  },
  badge: {
    padding: '3px 8px',
    borderRadius: 'var(--radius-sm)',
    background: 'var(--color-white)',
    border: '1px solid var(--color-border-red)',
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  copy: {
    maxWidth: '68ch',
    fontSize: '13px',
    lineHeight: 1.55,
    marginBottom: '12px',
  },
  toggle: {
    minHeight: '36px',
    padding: '7px 12px',
    border: '1px solid var(--color-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-red)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    marginTop: '16px',
    paddingTop: '16px',
    borderTop: '1px solid var(--color-border-red)',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    maxWidth: '440px',
  },
  label: {
    color: 'var(--color-red)',
    fontSize: '13px',
    fontWeight: 600,
  },
  input: {
    width: '100%',
    minWidth: 0,
    padding: '9px 11px',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-900)',
    fontSize: '14px',
  },
  textarea: {
    width: '100%',
    minHeight: '72px',
    padding: '9px 11px',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-900)',
    font: 'inherit',
    fontSize: '14px',
    resize: 'vertical',
  },
  help: {
    fontSize: '12px',
    lineHeight: 1.45,
  },
  error: {
    fontSize: '13px',
    lineHeight: 1.5,
    fontWeight: 600,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px',
  },
  submit: {
    minHeight: '38px',
    padding: '8px 14px',
    border: '1px solid var(--color-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-red)',
    color: 'var(--color-white)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  cancel: {
    minHeight: '38px',
    padding: '8px 12px',
    border: 0,
    background: 'transparent',
    color: 'var(--color-red)',
    fontSize: '13px',
    fontWeight: 600,
    textDecoration: 'underline',
    textUnderlineOffset: '3px',
    cursor: 'pointer',
  },
};

export function SafetyLockBanner({ planId, lock, onCleared }: SafetyLockBannerProps) {
  const formId = useId();
  const [showForm, setShowForm] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setShowForm(false);
    setConfirmation('');
    setNote('');
    setError(null);
  }, [lock.id]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmation !== 'CLEAR_SAFETY_LOCK' || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/plans/${planId}/safety-lock/clear`, {
        lockId: lock.id,
        confirmation,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      await onCleared();
    } catch (caught: unknown) {
      setError(getErrorMessage(caught, 'The safety lock could not be cleared. Try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const createdDate = lock.createdAt.slice(0, 10);

  return (
    <section style={styles.banner} aria-labelledby={`${formId}-heading`}>
      <div style={styles.headingRow}>
        <h2 id={`${formId}-heading`} style={styles.heading}>Training paused for safety</h2>
        <span style={styles.badge}>Safety lock active</span>
      </div>
      <p style={styles.copy}>
        {REASON_COPY[lock.reasonCode] ?? 'A recent check-in requires review before the plan can change.'}
        {' '}Plan adjustments are paused. If symptoms are severe or worsening, seek medical advice.
      </p>
      <p style={{ ...styles.copy, marginBottom: 0 }}>
        Locked {formatCalendarDate(createdDate)}. Clearing a lock does not erase the workout that created it.
      </p>

      {!showForm && (
        <div style={{ marginTop: '14px' }}>
          <button
            type="button"
            className="cadence-operate-focus"
            style={styles.toggle}
            aria-expanded={showForm}
            aria-controls={`${formId}-clear`}
            onClick={() => setShowForm(true)}
          >
            Review and clear lock
          </button>
        </div>
      )}

      {showForm && (
        <form
          id={`${formId}-clear`}
          style={styles.form}
          onSubmit={handleSubmit}
          aria-busy={submitting}
        >
          <input type="hidden" name="lockId" value={lock.id} />
          <div style={styles.field}>
            <label htmlFor={`${formId}-confirmation`} style={styles.label}>
              Type CLEAR_SAFETY_LOCK to confirm
            </label>
            <input
              id={`${formId}-confirmation`}
              className="cadence-operate-input"
              style={styles.input}
              type="text"
              value={confirmation}
              onChange={(event) => {
                setConfirmation(event.target.value);
                setError(null);
              }}
              autoComplete="off"
              spellCheck={false}
              required
              disabled={submitting}
              aria-describedby={`${formId}-confirmation-help`}
            />
            <span id={`${formId}-confirmation-help`} style={styles.help}>
              This confirms that you have reviewed the reason for the lock.
            </span>
          </div>
          <div style={styles.field}>
            <label htmlFor={`${formId}-note`} style={styles.label}>
              Note <span style={{ fontWeight: 400 }}>(optional)</span>
            </label>
            <textarea
              id={`${formId}-note`}
              className="cadence-operate-input"
              style={styles.textarea}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={1000}
              disabled={submitting}
              placeholder="What did you review before clearing the lock?"
            />
          </div>
          {error && <p style={styles.error} role="alert">{error}</p>}
          <div style={styles.actions}>
            <button
              type="submit"
              className="cadence-operate-focus"
              style={{
                ...styles.submit,
                opacity: submitting || confirmation !== 'CLEAR_SAFETY_LOCK' ? 0.55 : 1,
              }}
              disabled={submitting || confirmation !== 'CLEAR_SAFETY_LOCK'}
            >
              {submitting ? 'Clearing lock...' : 'Clear safety lock'}
            </button>
            <button
              type="button"
              className="cadence-operate-focus"
              style={styles.cancel}
              onClick={() => {
                setShowForm(false);
                setConfirmation('');
                setError(null);
              }}
              disabled={submitting}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
