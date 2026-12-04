import { useState } from 'react';
import { format } from 'date-fns';

export interface WorkoutFormData {
  planWorkoutId?: string | null;
  date: string;
  distanceKm: number;
  durationMinutes: number;
  perceivedEffort?: number | null;
  notes?: string | null;
  heartRateAvg?: number | null;
  heartRateMax?: number | null;
  elevationGain?: number | null;
  temperature?: number | null;
  weatherConditions?: string | null;
  routeName?: string | null;
  shoes?: string | null;
}

interface WorkoutFormProps {
  initialValues?: {
    planWorkoutId?: string | null;
    date?: string;
    distanceKm?: number | null;
    durationMinutes?: number | null;
    perceivedEffort?: number | null;
    notes?: string | null;
    description?: string;
  };
  onSubmit: (data: WorkoutFormData) => Promise<void>;
  onCancel?: () => void;
  submitLabel?: string;
}

interface FormErrors {
  date?: string;
  distanceKm?: string;
  durationMinutes?: string;
  perceivedEffort?: string;
}

const formStyle: Record<string, React.CSSProperties> = {
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    maxWidth: '480px',
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  label: {
    fontSize: '14px',
    fontWeight: 600,
    color: 'var(--color-gray-800)',
  },
  input: {
    padding: '10px 12px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    outline: 'none',
  },
  textarea: {
    padding: '10px 12px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    outline: 'none',
    resize: 'vertical' as const,
    minHeight: '80px',
  },
  select: {
    padding: '10px 12px',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    fontSize: '14px',
    outline: 'none',
    background: 'var(--color-white)',
  },
  error: {
    fontSize: '12px',
    color: '#dc2626',
  },
  badge: {
    display: 'inline-block',
    padding: '4px 10px',
    background: 'var(--color-primary-light)',
    color: 'var(--color-primary)',
    borderRadius: 'var(--radius-sm)',
    fontSize: '13px',
    fontWeight: 500,
    marginBottom: '8px',
  },
  advancedToggle: {
    background: 'none',
    border: 'none',
    color: 'var(--color-primary)',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 500,
    padding: 0,
    textAlign: 'left' as const,
  },
  advancedSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    padding: '12px',
    background: 'var(--color-gray-50)',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-gray-200)',
  },
  buttonRow: {
    display: 'flex',
    gap: '12px',
    marginTop: '8px',
  },
  submitButton: {
    padding: '10px 20px',
    background: 'var(--color-primary)',
    color: 'var(--color-white)',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
  },
  cancelButton: {
    padding: '10px 20px',
    background: 'var(--color-white)',
    color: 'var(--color-gray-600)',
    border: '1px solid var(--color-gray-200)',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 500,
  },
};

function todayString(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

export function WorkoutForm({ initialValues, onSubmit, onCancel, submitLabel }: WorkoutFormProps) {
  const [date, setDate] = useState(initialValues?.date || todayString());
  const [distanceKm, setDistanceKm] = useState(initialValues?.distanceKm ?? '');
  const [durationMinutes, setDurationMinutes] = useState(initialValues?.durationMinutes ?? '');
  const [perceivedEffort, setPerceivedEffort] = useState(initialValues?.perceivedEffort ?? '');
  const [notes, setNotes] = useState(initialValues?.notes || '');

  // Advanced fields
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [heartRateAvg, setHeartRateAvg] = useState('');
  const [heartRateMax, setHeartRateMax] = useState('');
  const [elevationGain, setElevationGain] = useState('');
  const [temperature, setTemperature] = useState('');
  const [weatherConditions, setWeatherConditions] = useState('');
  const [routeName, setRouteName] = useState('');
  const [shoes, setShoes] = useState('');

  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  function validate(): boolean {
    const newErrors: FormErrors = {};

    if (!date) newErrors.date = 'Date is required';

    const dist = Number(distanceKm);
    if (!distanceKm || isNaN(dist) || dist <= 0) {
      newErrors.distanceKm = 'Distance must be greater than 0';
    }

    const dur = Number(durationMinutes);
    if (!durationMinutes || isNaN(dur) || dur <= 0) {
      newErrors.durationMinutes = 'Duration must be greater than 0';
    }

    if (perceivedEffort !== '' && perceivedEffort !== null) {
      const pe = Number(perceivedEffort);
      if (isNaN(pe) || pe < 1 || pe > 10) {
        newErrors.perceivedEffort = 'Effort must be between 1 and 10';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      await onSubmit({
        planWorkoutId: initialValues?.planWorkoutId ?? null,
        date,
        distanceKm: Number(distanceKm),
        durationMinutes: Number(durationMinutes),
        perceivedEffort: perceivedEffort !== '' && perceivedEffort !== null ? Number(perceivedEffort) : null,
        notes: notes || null,
        heartRateAvg: heartRateAvg ? Number(heartRateAvg) : null,
        heartRateMax: heartRateMax ? Number(heartRateMax) : null,
        elevationGain: elevationGain ? Number(elevationGain) : null,
        temperature: temperature ? Number(temperature) : null,
        weatherConditions: weatherConditions || null,
        routeName: routeName || null,
        shoes: shoes || null,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form style={formStyle.form} onSubmit={handleSubmit}>
      {initialValues?.planWorkoutId && (
        <div style={formStyle.badge}>
          Logging: {initialValues.description || 'Planned workout'}
        </div>
      )}

      {/* Date */}
      <div style={formStyle.field}>
        <label style={formStyle.label} htmlFor="date">Date *</label>
        <input
          id="date"
          style={{
            ...formStyle.input,
            borderColor: errors.date ? '#dc2626' : undefined,
          }}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
        {/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(`${date}T12:00:00`).getTime()) && (
          <span style={{ display: 'block', marginTop: '5px', fontSize: '12px', lineHeight: 1.4, color: 'var(--color-gray-500)' }}>
            {format(new Date(`${date}T12:00:00`), 'EEEE, d MMMM yyyy')}
          </span>
        )}
        {errors.date && <span style={formStyle.error}>{errors.date}</span>}
      </div>

      {/* Distance */}
      <div style={formStyle.field}>
        <label style={formStyle.label} htmlFor="distance">Distance (km) *</label>
        <input
          id="distance"
          style={{
            ...formStyle.input,
            borderColor: errors.distanceKm ? '#dc2626' : undefined,
          }}
          type="number"
          step="0.01"
          min="0.01"
          value={distanceKm}
          onChange={(e) => setDistanceKm(e.target.value)}
          required
        />
        {errors.distanceKm && <span style={formStyle.error}>{errors.distanceKm}</span>}
      </div>

      {/* Duration */}
      <div style={formStyle.field}>
        <label style={formStyle.label} htmlFor="duration">Duration (minutes) *</label>
        <input
          id="duration"
          style={{
            ...formStyle.input,
            borderColor: errors.durationMinutes ? '#dc2626' : undefined,
          }}
          type="number"
          min="1"
          value={durationMinutes}
          onChange={(e) => setDurationMinutes(e.target.value)}
          required
        />
        {errors.durationMinutes && <span style={formStyle.error}>{errors.durationMinutes}</span>}
      </div>

      {/* Perceived Effort */}
      <div style={formStyle.field}>
        <label style={formStyle.label} htmlFor="effort">Perceived Effort (1-10)</label>
        <select
          id="effort"
          style={{
            ...formStyle.select,
            borderColor: errors.perceivedEffort ? '#dc2626' : undefined,
          }}
          value={perceivedEffort}
          onChange={(e) => setPerceivedEffort(e.target.value)}
        >
          <option value="">Select effort</option>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        {errors.perceivedEffort && <span style={formStyle.error}>{errors.perceivedEffort}</span>}
      </div>

      {/* Notes */}
      <div style={formStyle.field}>
        <label style={formStyle.label} htmlFor="notes">Notes</label>
        <textarea
          id="notes"
          style={formStyle.textarea}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
        />
      </div>

      {/* Advanced section */}
      <button
        type="button"
        style={formStyle.advancedToggle}
        onClick={() => setShowAdvanced(!showAdvanced)}
      >
        {showAdvanced ? '− Hide Advanced' : '+ Advanced'}
      </button>

      {showAdvanced && (
        <div style={formStyle.advancedSection}>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="hrAvg">Heart Rate Avg</label>
            <input
              id="hrAvg"
              style={formStyle.input}
              type="number"
              value={heartRateAvg}
              onChange={(e) => setHeartRateAvg(e.target.value)}
            />
          </div>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="hrMax">Heart Rate Max</label>
            <input
              id="hrMax"
              style={formStyle.input}
              type="number"
              value={heartRateMax}
              onChange={(e) => setHeartRateMax(e.target.value)}
            />
          </div>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="elevation">Elevation Gain (m)</label>
            <input
              id="elevation"
              style={formStyle.input}
              type="number"
              value={elevationGain}
              onChange={(e) => setElevationGain(e.target.value)}
            />
          </div>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="temperature">Temperature (°C)</label>
            <input
              id="temperature"
              style={formStyle.input}
              type="number"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
            />
          </div>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="weather">Weather Conditions</label>
            <input
              id="weather"
              style={formStyle.input}
              type="text"
              value={weatherConditions}
              onChange={(e) => setWeatherConditions(e.target.value)}
            />
          </div>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="routeName">Route Name</label>
            <input
              id="routeName"
              style={formStyle.input}
              type="text"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
            />
          </div>
          <div style={formStyle.field}>
            <label style={formStyle.label} htmlFor="shoes">Shoes</label>
            <input
              id="shoes"
              style={formStyle.input}
              type="text"
              value={shoes}
              onChange={(e) => setShoes(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Buttons */}
      <div style={formStyle.buttonRow}>
        <button
          type="submit"
          style={{
            ...formStyle.submitButton,
            opacity: submitting ? 0.7 : 1,
          }}
          disabled={submitting}
        >
          {submitting ? 'Saving...' : submitLabel || 'Save Workout'}
        </button>
        {onCancel && (
          <button type="button" style={formStyle.cancelButton} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
