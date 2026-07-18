import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { format, startOfWeek } from 'date-fns';
import { api } from '../../src/api/client';
import {
  WorkoutForm,
  type WorkoutFormData,
} from '../../src/components/WorkoutForm';

interface WeeklyWorkout {
  id: string;
  dayIndex: number;
  workoutType: string;
  description: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  paceTarget: string | null;
  status: 'planned' | 'logged';
}

interface WeeklyData {
  weekStart: string;
  days: WeeklyWorkout[];
}

export default function LogWorkoutScreen() {
  const { planWorkoutId } = useLocalSearchParams<{ planWorkoutId?: string }>();
  const router = useRouter();

  const [initialValues, setInitialValues] = useState<{
    planWorkoutId?: string | null;
    date?: string;
    distanceKm?: number | null;
    durationMinutes?: number | null;
    perceivedEffort?: number | null;
    notes?: string | null;
    description?: string;
    workoutType?: string;
  } | null>(planWorkoutId ? null : { planWorkoutId: null });

  const [loadingPlan, setLoadingPlan] = useState(!!planWorkoutId);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Fetch planned workout details when planWorkoutId is present
  useEffect(() => {
    if (!planWorkoutId) return;

    let cancelled = false;

    async function fetchPlannedWorkout() {
      setLoadingPlan(true);
      setLoadError(null);
      try {
        const today = new Date();
        const weekStart = startOfWeek(today, { weekStartsOn: 0 });
        const dateStr = format(weekStart, 'yyyy-MM-dd');

        const response = await api.get<WeeklyData>(
          `/workouts/weekly?date=${dateStr}`,
        );

        if (cancelled) return;

        const allDays = response.data.days || [];
        const planned = allDays.find((w) => w.id === planWorkoutId);

        if (planned) {
          const workoutDate = new Date(weekStart);
          workoutDate.setDate(workoutDate.getDate() + planned.dayIndex);

          setInitialValues({
            planWorkoutId,
            date: format(workoutDate, 'yyyy-MM-dd'),
            distanceKm: planned.distanceKm
              ? Number(planned.distanceKm)
              : null,
            durationMinutes: planned.durationMinutes,
            description: planned.description,
            workoutType: planned.workoutType,
          });
        } else {
          setInitialValues({
            planWorkoutId,
            date: format(today, 'yyyy-MM-dd'),
            description: 'Planned workout',
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err && typeof err === 'object' && 'message' in err
              ? (err as { message: string }).message
              : 'Failed to load planned workout';
          setLoadError(msg);
          setInitialValues({
            planWorkoutId,
            date: format(new Date(), 'yyyy-MM-dd'),
          });
        }
      } finally {
        if (!cancelled) setLoadingPlan(false);
      }
    }

    fetchPlannedWorkout();

    return () => {
      cancelled = true;
    };
  }, [planWorkoutId]);

  async function handleSubmit(data: WorkoutFormData) {
    try {
      await api.post('/workouts', {
        ...data,
        planWorkoutId: planWorkoutId || null,
      });
      Alert.alert('Workout Saved', 'Your workout has been logged.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to save workout';
      Alert.alert('Error', msg);
    }
  }

  function handleCancel() {
    router.back();
  }

  if (loadingPlan) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.stateText}>Loading planned workout...</Text>
      </View>
    );
  }

  if (loadError && !initialValues) {
    return (
      <View style={styles.centerState}>
        <Text style={styles.errorText}>{loadError}</Text>
        <Text style={styles.stateText}>
          Could not load planned workout details. Try logging as a free-form
          workout instead.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {initialValues && (
        <WorkoutForm
          initialValues={initialValues}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
          submitLabel={
            planWorkoutId ? 'Log Planned Workout' : 'Save Workout'
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#ffffff',
  },
  stateText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 12,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#dc2626',
    textAlign: 'center',
    marginBottom: 12,
  },
});
