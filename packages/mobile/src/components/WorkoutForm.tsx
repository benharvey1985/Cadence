import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  formatElapsedTime,
  getElapsedMilliseconds,
  toDurationMinutes,
} from '../utils/workoutTimer';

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
    workoutType?: string;
  };
  onSubmit: (data: WorkoutFormData) => Promise<void>;
  onCancel?: () => void;
  submitLabel?: string;
}

function todayString(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

export function WorkoutForm({
  initialValues,
  onSubmit,
  onCancel,
  submitLabel,
}: WorkoutFormProps) {
  const [date, setDate] = useState(initialValues?.date || todayString());
  const [distanceKm, setDistanceKm] = useState(
    initialValues?.distanceKm?.toString() || '',
  );
  const [durationMinutes, setDurationMinutes] = useState(
    initialValues?.durationMinutes?.toString() || '',
  );
  const [perceivedEffort, setPerceivedEffort] = useState(
    initialValues?.perceivedEffort?.toString() || '',
  );
  const [notes, setNotes] = useState(initialValues?.notes || '');

  const [elapsedMs, setElapsedMs] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const accumulatedMs = useRef(0);
  const timerStartedAt = useRef<number | null>(null);

  // Advanced fields
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [heartRateAvg, setHeartRateAvg] = useState('');
  const [heartRateMax, setHeartRateMax] = useState('');
  const [elevationGain, setElevationGain] = useState('');
  const [temperature, setTemperature] = useState('');
  const [weatherConditions, setWeatherConditions] = useState('');
  const [routeName, setRouteName] = useState('');
  const [shoes, setShoes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isTimerRunning) return;

    const updateElapsedTime = () => {
      setElapsedMs(
        getElapsedMilliseconds(
          accumulatedMs.current,
          timerStartedAt.current,
          Date.now(),
        ),
      );
    };

    updateElapsedTime();
    const interval = setInterval(updateElapsedTime, 250);

    return () => clearInterval(interval);
  }, [isTimerRunning]);

  function toggleTimer() {
    const now = Date.now();

    if (timerStartedAt.current !== null) {
      const totalElapsed = getElapsedMilliseconds(
        accumulatedMs.current,
        timerStartedAt.current,
        now,
      );
      accumulatedMs.current = totalElapsed;
      timerStartedAt.current = null;
      setElapsedMs(totalElapsed);
      setIsTimerRunning(false);
      return;
    }

    timerStartedAt.current = now;
    setIsTimerRunning(true);
  }

  function resetTimer() {
    accumulatedMs.current = 0;
    timerStartedAt.current = null;
    setElapsedMs(0);
    setIsTimerRunning(false);
  }

  function useElapsedTime() {
    const now = Date.now();
    const totalElapsed = getElapsedMilliseconds(
      accumulatedMs.current,
      timerStartedAt.current,
      now,
    );

    if (timerStartedAt.current !== null) {
      accumulatedMs.current = totalElapsed;
      timerStartedAt.current = now;
    }

    setElapsedMs(totalElapsed);
    setDurationMinutes(toDurationMinutes(totalElapsed));
    setErrors((currentErrors) => {
      const nextErrors = { ...currentErrors };
      delete nextErrors.durationMinutes;
      return nextErrors;
    });
  }

  function validate(): boolean {
    const newErrors: Record<string, string> = {};

    if (!date) {
      newErrors.date = 'Date is required';
    }

    const dist = Number(distanceKm);
    if (!distanceKm || isNaN(dist) || dist <= 0) {
      newErrors.distanceKm = 'Distance must be greater than 0';
    }

    const dur = Number(durationMinutes);
    if (!durationMinutes || isNaN(dur) || dur <= 0) {
      newErrors.durationMinutes = 'Duration must be greater than 0';
    }

    if (perceivedEffort !== '') {
      const pe = Number(perceivedEffort);
      if (isNaN(pe) || pe < 1 || pe > 10) {
        newErrors.perceivedEffort = 'Effort must be between 1 and 10';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  async function handleSubmit() {
    if (!validate()) return;

    setSubmitting(true);
    try {
      await onSubmit({
        planWorkoutId: initialValues?.planWorkoutId ?? null,
        date,
        distanceKm: Number(distanceKm),
        durationMinutes: Number(durationMinutes),
        perceivedEffort:
          perceivedEffort !== '' ? Number(perceivedEffort) : null,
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
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.formScroll}
        contentContainerStyle={styles.formContent}
        keyboardShouldPersistTaps="handled"
      >
        {initialValues?.planWorkoutId && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {initialValues.workoutType
                ? `${initialValues.workoutType}: ${initialValues.description || ''}`
                : initialValues.description || 'Planned workout'}
            </Text>
          </View>
        )}

        {/* Date */}
        <View style={styles.field}>
          <Text style={styles.label}>Date *</Text>
          <TextInput
            style={[styles.input, errors.date && styles.inputError]}
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#9ca3af"
          />
          {errors.date && (
            <Text style={styles.errorText}>{errors.date}</Text>
          )}
        </View>

        {/* Distance */}
        <View style={styles.field}>
          <Text style={styles.label}>Distance (km) *</Text>
          <TextInput
            style={[styles.input, errors.distanceKm && styles.inputError]}
            value={distanceKm}
            onChangeText={setDistanceKm}
            placeholder="e.g. 10.5"
            placeholderTextColor="#9ca3af"
            keyboardType="decimal-pad"
          />
          {errors.distanceKm && (
            <Text style={styles.errorText}>{errors.distanceKm}</Text>
          )}
        </View>

        {/* Workout Timer */}
        <View style={styles.timerCard}>
          <Text style={styles.timerLabel}>Workout Timer</Text>
          <Text
            style={styles.timerValue}
            accessibilityLabel={`Elapsed time ${formatElapsedTime(elapsedMs)}`}
          >
            {formatElapsedTime(elapsedMs)}
          </Text>
          <View style={styles.timerButtons}>
            <TouchableOpacity
              style={styles.timerButton}
              onPress={toggleTimer}
              accessibilityRole="button"
              accessibilityLabel={
                isTimerRunning
                  ? 'Pause timer'
                  : elapsedMs > 0
                    ? 'Resume timer'
                    : 'Start timer'
              }
            >
              <Text style={styles.timerButtonText}>
                {isTimerRunning
                  ? 'Pause'
                  : elapsedMs > 0
                    ? 'Resume'
                    : 'Start'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.timerButton,
                (!isTimerRunning && elapsedMs === 0) && styles.timerButtonDisabled,
              ]}
              onPress={resetTimer}
              disabled={!isTimerRunning && elapsedMs === 0}
              accessibilityRole="button"
              accessibilityLabel="Reset timer"
              accessibilityState={{
                disabled: !isTimerRunning && elapsedMs === 0,
              }}
            >
              <Text style={styles.timerButtonText}>Reset</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.timerButton,
                elapsedMs < 1000 && styles.timerButtonDisabled,
              ]}
              onPress={useElapsedTime}
              disabled={elapsedMs < 1000}
              accessibilityRole="button"
              accessibilityLabel="Use elapsed time as workout duration"
              accessibilityState={{ disabled: elapsedMs < 1000 }}
            >
              <Text style={styles.timerButtonText}>Use Time</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.timerHint}>
            Start the stopwatch, then tap Use Time to fill the duration below.
          </Text>
        </View>

        {/* Duration */}
        <View style={styles.field}>
          <Text style={styles.label}>Duration (minutes) *</Text>
          <TextInput
            style={[styles.input, errors.durationMinutes && styles.inputError]}
            value={durationMinutes}
            onChangeText={setDurationMinutes}
            placeholder="e.g. 55"
            placeholderTextColor="#9ca3af"
            keyboardType="number-pad"
          />
          {errors.durationMinutes && (
            <Text style={styles.errorText}>{errors.durationMinutes}</Text>
          )}
        </View>

        {/* Perceived Effort */}
        <View style={styles.field}>
          <Text style={styles.label}>Perceived Effort (1-10)</Text>
          <TextInput
            style={[
              styles.input,
              errors.perceivedEffort && styles.inputError,
            ]}
            value={perceivedEffort}
            onChangeText={setPerceivedEffort}
            placeholder="1-10"
            placeholderTextColor="#9ca3af"
            keyboardType="number-pad"
          />
          {errors.perceivedEffort && (
            <Text style={styles.errorText}>{errors.perceivedEffort}</Text>
          )}
        </View>

        {/* Notes */}
        <View style={styles.field}>
          <Text style={styles.label}>Notes</Text>
          <TextInput
            style={styles.textarea}
            value={notes}
            onChangeText={setNotes}
            placeholder="How did the run feel?"
            placeholderTextColor="#9ca3af"
            multiline
            numberOfLines={3}
            maxLength={1000}
          />
        </View>

        {/* Advanced Toggle */}
        <TouchableOpacity
          style={styles.advancedToggle}
          onPress={() => setShowAdvanced(!showAdvanced)}
        >
          <Text style={styles.advancedToggleText}>
            {showAdvanced ? '− Hide Advanced' : '+ Advanced'}
          </Text>
        </TouchableOpacity>

        {showAdvanced && (
          <View style={styles.advancedSection}>
            <View style={styles.field}>
              <Text style={styles.label}>Heart Rate Avg</Text>
              <TextInput
                style={styles.input}
                value={heartRateAvg}
                onChangeText={setHeartRateAvg}
                keyboardType="number-pad"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Heart Rate Max</Text>
              <TextInput
                style={styles.input}
                value={heartRateMax}
                onChangeText={setHeartRateMax}
                keyboardType="number-pad"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Elevation Gain (m)</Text>
              <TextInput
                style={styles.input}
                value={elevationGain}
                onChangeText={setElevationGain}
                keyboardType="decimal-pad"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Temperature (°C)</Text>
              <TextInput
                style={styles.input}
                value={temperature}
                onChangeText={setTemperature}
                keyboardType="decimal-pad"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Weather Conditions</Text>
              <TextInput
                style={styles.input}
                value={weatherConditions}
                onChangeText={setWeatherConditions}
                placeholder="e.g. Sunny, 15°C"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Route Name</Text>
              <TextInput
                style={styles.input}
                value={routeName}
                onChangeText={setRouteName}
                placeholder="Route name"
                placeholderTextColor="#9ca3af"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Shoes</Text>
              <TextInput
                style={styles.input}
                value={shoes}
                onChangeText={setShoes}
                placeholder="Shoe brand/model"
                placeholderTextColor="#9ca3af"
              />
            </View>
          </View>
        )}

        {/* Buttons */}
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.submitButton, submitting && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text style={styles.submitButtonText}>
                {submitLabel || 'Save Workout'}
              </Text>
            )}
          </TouchableOpacity>
          {onCancel && (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onCancel}
              disabled={submitting}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  formScroll: {
    flex: 1,
  },
  formContent: {
    padding: 16,
    gap: 16,
  },
  badge: {
    backgroundColor: '#eff6ff',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  badgeText: {
    color: '#1d4ed8',
    fontSize: 14,
    fontWeight: '500',
  },
  field: {
    gap: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  inputError: {
    borderColor: '#dc2626',
  },
  textarea: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: '#111827',
    backgroundColor: '#f9fafb',
    minHeight: 80,
    textAlignVertical: 'top',
  },
  errorText: {
    fontSize: 12,
    color: '#dc2626',
  },
  timerCard: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  timerLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e40af',
    textAlign: 'center',
  },
  timerValue: {
    fontSize: 40,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  timerButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  timerButton: {
    flexGrow: 1,
    flexBasis: 80,
    backgroundColor: '#2563eb',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  timerButtonDisabled: {
    opacity: 0.45,
  },
  timerButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  timerHint: {
    fontSize: 12,
    color: '#1d4ed8',
    textAlign: 'center',
  },
  advancedToggle: {
    paddingVertical: 8,
  },
  advancedToggleText: {
    color: '#2563eb',
    fontSize: 14,
    fontWeight: '500',
  },
  advancedSection: {
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  submitButton: {
    flex: 1,
    backgroundColor: '#2563eb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  cancelButton: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  cancelButtonText: {
    color: '#6b7280',
    fontSize: 16,
    fontWeight: '500',
  },
});
