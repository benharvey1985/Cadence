import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import type { WorkoutOutcome, WorkoutPrescription } from '../types/training';
import { formatCalendarDate } from '../utils/training';
import { PrescriptionSummary } from './PrescriptionSummary';

interface BeginnerWorkoutFormProps {
  planWorkoutId: string;
  date: string;
  prescription: WorkoutPrescription;
  plannedDurationMinutes?: number | null;
  onSubmit: (data: BeginnerWorkoutFormData) => Promise<void>;
  onCancel?: () => void;
}

interface CheckInData {
  durationMinutes: number;
  perceivedEffort: number;
  soreness: number;
  painFlag: boolean;
  illnessFlag: boolean;
  extraWalkBreaks: number;
  actualWorkoutType: 'run_walk' | 'easy_run';
  distanceKm: number | null;
  notes: string | null;
}

export type BeginnerWorkoutFormData = {
  planWorkoutId: string;
  date: string;
  outcome: 'completed' | 'partial';
} & CheckInData | {
  planWorkoutId: string;
  date: string;
  outcome: 'skipped';
  durationMinutes: 0;
  perceivedEffort: null;
  soreness: null;
  painFlag: boolean;
  illnessFlag: boolean;
  extraWalkBreaks: null;
  actualWorkoutType: null;
  distanceKm: null;
  skipReason: 'schedule' | 'fatigue' | 'illness' | 'injury' | 'weather' | 'other';
  notes: string;
};

type FormErrors = Partial<Record<
  'outcome' | 'durationMinutes' | 'perceivedEffort' | 'soreness' | 'painFlag'
  | 'illnessFlag' | 'extraWalkBreaks' | 'actualWorkoutType' | 'distanceKm'
  | 'skipReason' | 'notes',
  string
>>;

const styles: Record<string, CSSProperties> = {
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '18px',
    maxWidth: '620px',
  },
  prescription: {
    padding: '12px 14px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-gray-50)',
  },
  prescriptionLabel: {
    color: 'var(--color-gray-600)',
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    marginBottom: '5px',
  },
  fieldset: {
    border: 0,
    minWidth: 0,
  },
  legend: {
    padding: 0,
    color: 'var(--color-gray-900)',
    fontSize: '14px',
    lineHeight: 1.4,
    fontWeight: 650,
    marginBottom: '8px',
  },
  choices: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '8px',
  },
  choice: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '7px',
    minHeight: '42px',
    padding: '9px 10px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-800)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  choiceSelected: {
    borderColor: 'var(--color-primary)',
    background: 'rgba(37, 99, 235, 0.07)',
    color: 'var(--color-blue-900)',
  },
  radio: {
    width: '15px',
    height: '15px',
    accentColor: 'var(--color-primary)',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    minWidth: 0,
  },
  label: {
    color: 'var(--color-gray-800)',
    fontSize: '13px',
    lineHeight: 1.4,
    fontWeight: 600,
  },
  optional: {
    color: 'var(--color-gray-600)',
    fontWeight: 400,
  },
  input: {
    width: '100%',
    minWidth: 0,
    minHeight: '40px',
    padding: '9px 11px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-900)',
    font: 'inherit',
    fontSize: '14px',
  },
  inputReadOnly: {
    background: 'var(--color-gray-50)',
    color: 'var(--color-gray-600)',
  },
  textarea: {
    width: '100%',
    minHeight: '86px',
    padding: '9px 11px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-900)',
    font: 'inherit',
    fontSize: '14px',
    resize: 'vertical',
  },
  invalid: {
    borderColor: 'var(--color-red)',
  },
  disabled: {
    background: 'var(--color-gray-100)',
    color: 'var(--color-gray-600)',
    cursor: 'not-allowed',
  },
  help: {
    color: 'var(--color-gray-600)',
    fontSize: '12px',
    lineHeight: 1.45,
  },
  error: {
    color: 'var(--color-red)',
    fontSize: '12px',
    lineHeight: 1.45,
    fontWeight: 500,
  },
  branch: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    paddingTop: '18px',
    borderTop: '1px solid var(--color-gray-200)',
  },
  branchHeading: {
    color: 'var(--color-gray-900)',
    fontSize: '16px',
    lineHeight: 1.4,
    fontWeight: 650,
  },
  booleanRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px 14px',
  },
  booleanChoices: {
    display: 'flex',
    gap: '8px',
  },
  booleanChoice: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    minHeight: '36px',
    padding: '7px 11px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-800)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  safetyHint: {
    padding: '9px 11px',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-red-light)',
    color: 'var(--color-red)',
    fontSize: '12px',
    lineHeight: 1.5,
  },
  formError: {
    padding: '10px 12px',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-red-light)',
    color: 'var(--color-red)',
    fontSize: '13px',
    lineHeight: 1.5,
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    paddingTop: '2px',
  },
  submit: {
    minHeight: '42px',
    padding: '10px 18px',
    border: '1px solid var(--color-primary)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-primary)',
    color: 'var(--color-white)',
    fontSize: '14px',
    fontWeight: 650,
    cursor: 'pointer',
  },
  cancel: {
    minHeight: '42px',
    padding: '10px 16px',
    border: '1px solid var(--color-gray-300)',
    borderRadius: 'var(--radius-md)',
    background: 'var(--color-white)',
    color: 'var(--color-gray-800)',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
  },
};

function parseBoolean(value: string): boolean | null {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

export function BeginnerWorkoutForm({
  planWorkoutId,
  date,
  prescription,
  plannedDurationMinutes,
  onSubmit,
  onCancel,
}: BeginnerWorkoutFormProps) {
  const id = useId();
  const [outcome, setOutcome] = useState<WorkoutOutcome | ''>('');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [perceivedEffort, setPerceivedEffort] = useState('');
  const [soreness, setSoreness] = useState('');
  const [painFlag, setPainFlag] = useState('');
  const [illnessFlag, setIllnessFlag] = useState('');
  const [extraWalkBreaks, setExtraWalkBreaks] = useState('0');
  const [actualWorkoutType, setActualWorkoutType] = useState('');
  const [distanceKm, setDistanceKm] = useState('');
  const [skipReason, setSkipReason] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const pain = parseBoolean(painFlag);
  const illness = parseBoolean(illnessFlag);
  const needsReview = pain === true || illness === true
    || (outcome === 'skipped' && (skipReason === 'injury' || skipReason === 'illness'));

  function clearError(field: keyof FormErrors) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function validate(): FormErrors {
    const nextErrors: FormErrors = {};
    if (!outcome) {
      nextErrors.outcome = 'Choose completed, partial, or skipped.';
      return nextErrors;
    }

    if (outcome === 'skipped') {
      if (!skipReason) nextErrors.skipReason = 'Choose a reason for skipping.';
      if (!notes.trim()) nextErrors.notes = 'Add a short note about why you skipped.';
      if (pain === null) nextErrors.painFlag = 'Choose Yes or No.';
      if (illness === null) nextErrors.illnessFlag = 'Choose Yes or No.';
      return nextErrors;
    }

    const duration = Number(durationMinutes);
    if (!durationMinutes || !Number.isInteger(duration) || duration <= 0) {
      nextErrors.durationMinutes = 'Enter the actual duration in whole minutes.';
    }
    const effort = Number(perceivedEffort);
    if (!perceivedEffort || !Number.isInteger(effort) || effort < 1 || effort > 10) {
      nextErrors.perceivedEffort = 'Choose an RPE from 1 to 10.';
    }
    const sorenessValue = Number(soreness);
    if (soreness === '' || !Number.isInteger(sorenessValue) || sorenessValue < 0 || sorenessValue > 10) {
      nextErrors.soreness = 'Enter soreness from 0 to 10.';
    }
    if (pain === null) nextErrors.painFlag = 'Choose Yes or No.';
    if (illness === null) nextErrors.illnessFlag = 'Choose Yes or No.';
    const breaks = Number(extraWalkBreaks);
    if (extraWalkBreaks === '' || !Number.isInteger(breaks) || breaks < 0 || breaks > 20) {
      nextErrors.extraWalkBreaks = 'Enter a whole number from 0 to 20.';
    }
    if (actualWorkoutType !== 'run_walk' && actualWorkoutType !== 'easy_run') {
      nextErrors.actualWorkoutType = 'Choose the workout type you actually did.';
    }
    if (distanceKm !== '') {
      const distance = Number(distanceKm);
      if (!Number.isFinite(distance) || distance < 0) {
        nextErrors.distanceKm = 'Distance cannot be negative.';
      }
    }
    return nextErrors;
  }

  function focusFirstError(nextErrors: FormErrors) {
    const order: Array<keyof FormErrors> = [
      'outcome', 'durationMinutes', 'perceivedEffort', 'soreness', 'painFlag',
      'illnessFlag', 'extraWalkBreaks', 'actualWorkoutType', 'distanceKm', 'skipReason', 'notes',
    ];
    const first = order.find((field) => nextErrors[field]);
    if (!first) return;
    const target = document.getElementById(`${id}-${first}`);
    target?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      if (outcome === 'skipped') {
        await onSubmit({
          planWorkoutId,
          date,
          outcome,
          durationMinutes: 0,
          perceivedEffort: null,
          soreness: null,
          painFlag: pain!,
          illnessFlag: illness!,
          extraWalkBreaks: null,
          actualWorkoutType: null,
          distanceKm: null,
          skipReason: skipReason as 'schedule' | 'fatigue' | 'illness' | 'injury' | 'weather' | 'other',
          notes: notes.trim(),
        });
      } else if (outcome === 'completed' || outcome === 'partial') {
        await onSubmit({
          planWorkoutId,
          date,
          outcome,
          durationMinutes: Number(durationMinutes),
          perceivedEffort: Number(perceivedEffort),
          soreness: Number(soreness),
          painFlag: pain!,
          illnessFlag: illness!,
          extraWalkBreaks: Number(extraWalkBreaks),
          actualWorkoutType: actualWorkoutType as 'run_walk' | 'easy_run',
          distanceKm: distanceKm === '' ? null : Number(distanceKm),
          notes: notes.trim() || null,
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const disabledStyle = submitting ? styles.disabled : {};

  return (
    <form style={styles.form} onSubmit={handleSubmit} noValidate aria-busy={submitting}>
      <div style={styles.prescription}>
        <p style={styles.prescriptionLabel}>Planned session</p>
        <PrescriptionSummary
          prescription={prescription}
          plannedDurationMinutes={plannedDurationMinutes}
        />
      </div>

      <div style={styles.field}>
        <label htmlFor={`${id}-date`} style={styles.label}>Scheduled date</label>
        <input
          id={`${id}-date`}
          className="cadence-operate-input"
          style={{ ...styles.input, ...styles.inputReadOnly, ...disabledStyle }}
          type="date"
          value={date}
          readOnly
          disabled={submitting}
        />
        <span style={styles.help}>{formatCalendarDate(date)} · This planned workout must be logged on its scheduled date.</span>
      </div>

      <fieldset
        id={`${id}-outcome`}
        style={styles.fieldset}
        disabled={submitting}
        aria-describedby={errors.outcome ? `${id}-outcome-error` : undefined}
        tabIndex={-1}
      >
        <legend style={styles.legend}>How did this session go? *</legend>
        <div style={styles.choices}>
          {([
            ['completed', 'Completed'],
            ['partial', 'Partial'],
            ['skipped', 'Skipped'],
          ] as const).map(([value, label]) => (
            <label
              key={value}
              style={{
                ...styles.choice,
                ...(outcome === value ? styles.choiceSelected : {}),
                ...(submitting ? styles.disabled : {}),
              }}
            >
              <input
                className="cadence-operate-input"
                style={styles.radio}
                type="radio"
                name={`${id}-outcome`}
                value={value}
                checked={outcome === value}
                onChange={() => {
                  setOutcome(value);
                  setErrors({});
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {errors.outcome && <p id={`${id}-outcome-error`} style={{ ...styles.error, marginTop: '6px' }}>{errors.outcome}</p>}
      </fieldset>

      {(outcome === 'completed' || outcome === 'partial') && (
        <div style={styles.branch}>
          <h2 style={styles.branchHeading}>Session check-in</h2>

          <div style={styles.field}>
            <label htmlFor={`${id}-durationMinutes`} style={styles.label}>Actual duration (minutes) *</label>
            <input
              id={`${id}-durationMinutes`}
              className="cadence-operate-input"
              style={{ ...styles.input, ...(errors.durationMinutes ? styles.invalid : {}), ...disabledStyle }}
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={durationMinutes}
              onChange={(event) => {
                setDurationMinutes(event.target.value);
                clearError('durationMinutes');
              }}
              required
              disabled={submitting}
              aria-invalid={Boolean(errors.durationMinutes)}
              aria-describedby={errors.durationMinutes ? `${id}-durationMinutes-error` : undefined}
            />
            {errors.durationMinutes && <span id={`${id}-durationMinutes-error`} style={styles.error}>{errors.durationMinutes}</span>}
          </div>

          <div className="cadence-beginner-form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '14px' }}>
            <div style={styles.field}>
              <label htmlFor={`${id}-perceivedEffort`} style={styles.label}>RPE (1–10) *</label>
              <select
                id={`${id}-perceivedEffort`}
                className="cadence-operate-input"
                style={{ ...styles.input, ...(errors.perceivedEffort ? styles.invalid : {}), ...disabledStyle }}
                value={perceivedEffort}
                onChange={(event) => {
                  setPerceivedEffort(event.target.value);
                  clearError('perceivedEffort');
                }}
                required
                disabled={submitting}
                aria-invalid={Boolean(errors.perceivedEffort)}
                aria-describedby={`${id}-rpe-help${errors.perceivedEffort ? ` ${id}-perceivedEffort-error` : ''}`}
              >
                <option value="">Select RPE</option>
                {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
              <span id={`${id}-rpe-help`} style={styles.help}>1 is very easy; 10 is maximum effort.</span>
              {errors.perceivedEffort && <span id={`${id}-perceivedEffort-error`} style={styles.error}>{errors.perceivedEffort}</span>}
            </div>

            <div style={styles.field}>
              <label htmlFor={`${id}-soreness`} style={styles.label}>Soreness (0–10) *</label>
              <input
                id={`${id}-soreness`}
                className="cadence-operate-input"
                style={{ ...styles.input, ...(errors.soreness ? styles.invalid : {}), ...disabledStyle }}
                type="number"
                inputMode="numeric"
                min="0"
                max="10"
                step="1"
                value={soreness}
                onChange={(event) => {
                  setSoreness(event.target.value);
                  clearError('soreness');
                }}
                required
                disabled={submitting}
                aria-invalid={Boolean(errors.soreness)}
                aria-describedby={errors.soreness ? `${id}-soreness-error` : undefined}
              />
              {errors.soreness && <span id={`${id}-soreness-error`} style={styles.error}>{errors.soreness}</span>}
            </div>
          </div>

          <fieldset
            id={`${id}-painFlag`}
            style={{ ...styles.fieldset, ...styles.booleanRow }}
            disabled={submitting}
            aria-describedby={errors.painFlag ? `${id}-painFlag-error` : undefined}
            tabIndex={-1}
          >
            <legend style={{ ...styles.legend, marginBottom: 0 }}>Did you experience pain? *</legend>
            <div style={styles.booleanChoices}>
              {[['false', 'No'], ['true', 'Yes']].map(([value, label]) => (
                <label key={value} style={{ ...styles.booleanChoice, ...(painFlag === value ? styles.choiceSelected : {}), ...(submitting ? styles.disabled : {}) }}>
                  <input
                    className="cadence-operate-input"
                    style={styles.radio}
                    type="radio"
                    name={`${id}-painFlag`}
                    value={value}
                    checked={painFlag === value}
                    onChange={() => {
                      setPainFlag(value);
                      clearError('painFlag');
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            {errors.painFlag && <span id={`${id}-painFlag-error`} style={{ ...styles.error, flexBasis: '100%' }}>{errors.painFlag}</span>}
          </fieldset>

          <fieldset
            id={`${id}-illnessFlag`}
            style={{ ...styles.fieldset, ...styles.booleanRow }}
            disabled={submitting}
            aria-describedby={errors.illnessFlag ? `${id}-illnessFlag-error` : undefined}
            tabIndex={-1}
          >
            <legend style={{ ...styles.legend, marginBottom: 0 }}>Were you ill? *</legend>
            <div style={styles.booleanChoices}>
              {[['false', 'No'], ['true', 'Yes']].map(([value, label]) => (
                <label key={value} style={{ ...styles.booleanChoice, ...(illnessFlag === value ? styles.choiceSelected : {}), ...(submitting ? styles.disabled : {}) }}>
                  <input
                    className="cadence-operate-input"
                    style={styles.radio}
                    type="radio"
                    name={`${id}-illnessFlag`}
                    value={value}
                    checked={illnessFlag === value}
                    onChange={() => {
                      setIllnessFlag(value);
                      clearError('illnessFlag');
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            {errors.illnessFlag && <span id={`${id}-illnessFlag-error`} style={{ ...styles.error, flexBasis: '100%' }}>{errors.illnessFlag}</span>}
          </fieldset>

          {needsReview && (
            <p style={styles.safetyHint} role="status">
              Reporting pain or illness activates a safety lock. Plan changes will pause until you review and clear the lock.
            </p>
          )}

          <div className="cadence-beginner-form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '14px' }}>
            <div style={styles.field}>
              <label htmlFor={`${id}-extraWalkBreaks`} style={styles.label}>Extra walk breaks (0–20) *</label>
              <input
                id={`${id}-extraWalkBreaks`}
                className="cadence-operate-input"
                style={{ ...styles.input, ...(errors.extraWalkBreaks ? styles.invalid : {}), ...disabledStyle }}
                type="number"
                inputMode="numeric"
                min="0"
                max="20"
                step="1"
                value={extraWalkBreaks}
                onChange={(event) => {
                  setExtraWalkBreaks(event.target.value);
                  clearError('extraWalkBreaks');
                }}
                required
                disabled={submitting}
                aria-invalid={Boolean(errors.extraWalkBreaks)}
                aria-describedby={errors.extraWalkBreaks ? `${id}-extraWalkBreaks-error` : undefined}
              />
              {errors.extraWalkBreaks && <span id={`${id}-extraWalkBreaks-error`} style={styles.error}>{errors.extraWalkBreaks}</span>}
            </div>

            <div style={styles.field}>
              <label htmlFor={`${id}-actualWorkoutType`} style={styles.label}>Actual workout type *</label>
              <select
                id={`${id}-actualWorkoutType`}
                className="cadence-operate-input"
                style={{ ...styles.input, ...(errors.actualWorkoutType ? styles.invalid : {}), ...disabledStyle }}
                value={actualWorkoutType}
                onChange={(event) => {
                  setActualWorkoutType(event.target.value);
                  clearError('actualWorkoutType');
                }}
                required
                disabled={submitting}
                aria-invalid={Boolean(errors.actualWorkoutType)}
                aria-describedby={errors.actualWorkoutType ? `${id}-actualWorkoutType-error` : undefined}
              >
                <option value="">Select type</option>
                <option value="run_walk">Run/walk intervals</option>
                <option value="easy_run">Easy run</option>
              </select>
              {errors.actualWorkoutType && <span id={`${id}-actualWorkoutType-error`} style={styles.error}>{errors.actualWorkoutType}</span>}
            </div>
          </div>

          <div style={styles.field}>
            <label htmlFor={`${id}-distanceKm`} style={styles.label}>
              Distance (km) <span style={styles.optional}>(optional)</span>
            </label>
            <input
              id={`${id}-distanceKm`}
              className="cadence-operate-input"
              style={{ ...styles.input, ...(errors.distanceKm ? styles.invalid : {}), ...disabledStyle }}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={distanceKm}
              onChange={(event) => {
                setDistanceKm(event.target.value);
                clearError('distanceKm');
              }}
              disabled={submitting}
              aria-invalid={Boolean(errors.distanceKm)}
              aria-describedby={errors.distanceKm ? `${id}-distanceKm-error` : undefined}
            />
            {errors.distanceKm && <span id={`${id}-distanceKm-error`} style={styles.error}>{errors.distanceKm}</span>}
          </div>

          <div style={styles.field}>
            <label htmlFor={`${id}-notes`} style={styles.label}>
              Notes <span style={styles.optional}>(optional)</span>
            </label>
            <textarea
              id={`${id}-notes`}
              className="cadence-operate-input"
              style={{ ...styles.textarea, ...disabledStyle }}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              disabled={submitting}
            />
          </div>
        </div>
      )}

      {outcome === 'skipped' && (
        <div style={styles.branch}>
          <h2 style={styles.branchHeading}>Skipped session</h2>
          <div style={styles.field}>
            <label htmlFor={`${id}-skipReason`} style={styles.label}>Reason for skipping *</label>
            <select
              id={`${id}-skipReason`}
              className="cadence-operate-input"
              style={{ ...styles.input, ...(errors.skipReason ? styles.invalid : {}), ...disabledStyle }}
              value={skipReason}
              onChange={(event) => {
                setSkipReason(event.target.value);
                clearError('skipReason');
              }}
              required
              disabled={submitting}
              aria-invalid={Boolean(errors.skipReason)}
              aria-describedby={errors.skipReason ? `${id}-skipReason-error` : undefined}
            >
              <option value="">Select a reason</option>
              <option value="schedule">Schedule</option>
              <option value="fatigue">Fatigue</option>
              <option value="illness">Illness</option>
              <option value="injury">Injury</option>
              <option value="weather">Weather</option>
              <option value="other">Other</option>
            </select>
            {errors.skipReason && <span id={`${id}-skipReason-error`} style={styles.error}>{errors.skipReason}</span>}
          </div>

          <fieldset
            id={`${id}-painFlag`}
            style={{ ...styles.fieldset, ...styles.booleanRow }}
            disabled={submitting}
            aria-describedby={errors.painFlag ? `${id}-painFlag-error` : undefined}
            tabIndex={-1}
          >
            <legend style={{ ...styles.legend, marginBottom: 0 }}>Did you experience pain? *</legend>
            <div style={styles.booleanChoices}>
              {[['false', 'No'], ['true', 'Yes']].map(([value, label]) => (
                <label key={value} style={{ ...styles.booleanChoice, ...(painFlag === value ? styles.choiceSelected : {}), ...(submitting ? styles.disabled : {}) }}>
                  <input
                    className="cadence-operate-input"
                    style={styles.radio}
                    type="radio"
                    name={`${id}-painFlag`}
                    value={value}
                    checked={painFlag === value}
                    onChange={() => {
                      setPainFlag(value);
                      clearError('painFlag');
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            {errors.painFlag && <span id={`${id}-painFlag-error`} style={{ ...styles.error, flexBasis: '100%' }}>{errors.painFlag}</span>}
          </fieldset>

          <fieldset
            id={`${id}-illnessFlag`}
            style={{ ...styles.fieldset, ...styles.booleanRow }}
            disabled={submitting}
            aria-describedby={errors.illnessFlag ? `${id}-illnessFlag-error` : undefined}
            tabIndex={-1}
          >
            <legend style={{ ...styles.legend, marginBottom: 0 }}>Were you ill? *</legend>
            <div style={styles.booleanChoices}>
              {[['false', 'No'], ['true', 'Yes']].map(([value, label]) => (
                <label key={value} style={{ ...styles.booleanChoice, ...(illnessFlag === value ? styles.choiceSelected : {}), ...(submitting ? styles.disabled : {}) }}>
                  <input
                    className="cadence-operate-input"
                    style={styles.radio}
                    type="radio"
                    name={`${id}-illnessFlag`}
                    value={value}
                    checked={illnessFlag === value}
                    onChange={() => {
                      setIllnessFlag(value);
                      clearError('illnessFlag');
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            {errors.illnessFlag && <span id={`${id}-illnessFlag-error`} style={{ ...styles.error, flexBasis: '100%' }}>{errors.illnessFlag}</span>}
          </fieldset>

          {needsReview && (
            <p style={styles.safetyHint} role="status">
              Reporting pain, illness, or an injury-related skip activates a safety lock. Plan changes will pause until you review and clear the lock.
            </p>
          )}

          <div style={styles.field}>
            <label htmlFor={`${id}-notes`} style={styles.label}>Notes *</label>
            <textarea
              id={`${id}-notes`}
              className="cadence-operate-input"
              style={{ ...styles.textarea, ...(errors.notes ? styles.invalid : {}), ...disabledStyle }}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                clearError('notes');
              }}
              maxLength={1000}
              placeholder="Briefly describe what happened."
              required
              disabled={submitting}
              aria-invalid={Boolean(errors.notes)}
              aria-describedby={errors.notes ? `${id}-notes-error` : undefined}
            />
            {errors.notes && <span id={`${id}-notes-error`} style={styles.error}>{errors.notes}</span>}
          </div>
        </div>
      )}

      {Object.keys(errors).length > 0 && (
        <p style={styles.formError} role="alert">Check the highlighted fields before saving this outcome.</p>
      )}

      <div style={styles.actions}>
        <button
          type="submit"
          className="cadence-operate-focus"
          style={{ ...styles.submit, opacity: submitting ? 0.6 : 1 }}
          disabled={submitting}
        >
          {submitting ? 'Saving outcome...' : 'Save outcome'}
        </button>
        {onCancel && (
          <button
            type="button"
            className="cadence-operate-focus"
            style={{ ...styles.cancel, ...(submitting ? styles.disabled : {}) }}
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
