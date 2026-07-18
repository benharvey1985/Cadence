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
import { Q } from '@nozbe/watermelondb';
import { database, PlanWorkout, WorkoutLog } from '../../src/db';
import { syncDatabase } from '../../src/db/sync';
import { useOfflineStatus } from '../_layout';
import {
  WorkoutForm,
  type WorkoutFormData,
} from '../../src/components/WorkoutForm';

export default function LogWorkoutScreen() {
  const { planWorkoutId } = useLocalSearchParams<{ planWorkoutId?: string }>();
  const router = useRouter();
  const { triggerSync, isOnline } = useOfflineStatus();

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

  // Fetch planned workout details from local WatermelonDB
  useEffect(() => {
    if (!planWorkoutId) return;

    let cancelled = false;

    async function fetchPlannedWorkout() {
      setLoadingPlan(true);
      setLoadError(null);
      try {
        // Fetch the planned workout from local DB
        const planWorkouts = await database.get<PlanWorkout>('plan_workouts').query(
          Q.where('id', planWorkoutId as string),
        ).fetch();

        if (cancelled) return;

        if (planWorkouts.length > 0) {
          const planned = planWorkouts[0];

          // Get the plan week to calculate the date
          const planWeeks = await database.get('plan_weeks').query(
            Q.where('id', planned.planWeekId),
          ).fetch();

          let workoutDate: Date;
          if (planWeeks.length > 0) {
            const weekStart = startOfWeek(new Date(), { weekStartsOn: 0 });
            workoutDate = new Date(weekStart);
            workoutDate.setDate(weekStart.getDate() + planned.dayIndex);
          } else {
            workoutDate = new Date();
          }

          setInitialValues({
            planWorkoutId,
            date: format(workoutDate, 'yyyy-MM-dd'),
            distanceKm: planned.distanceKm ?? null,
            durationMinutes: planned.durationMinutes ?? null,
            description: planned.description ?? '',
            workoutType: planned.workoutType,
          });
        } else {
          setInitialValues({
            planWorkoutId,
            date: format(new Date(), 'yyyy-MM-dd'),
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
      // Write to WatermelonDB first
      await database.write(async () => {
        await database.get<WorkoutLog>('workout_logs').create((log) => {
          (log as any).planWorkoutId = planWorkoutId ?? null;
          (log as any).date = data.date;
          (log as any).distanceKm = data.distanceKm;
          (log as any).durationMinutes = data.durationMinutes;
          (log as any).perceivedEffort = data.perceivedEffort ?? null;
          (log as any).notes = data.notes ?? null;
          (log as any).heartRateAvg = data.heartRateAvg ?? null;
          (log as any).heartRateMax = data.heartRateMax ?? null;
          (log as any).elevationGain = data.elevationGain ?? null;
          (log as any).temperature = data.temperature ?? null;
          (log as any).weatherConditions = data.weatherConditions ?? null;
          (log as any).routeName = data.routeName ?? null;
          (log as any).shoes = data.shoes ?? null;
        });
      });

      // Trigger sync if online
      if (isOnline) {
        await syncDatabase();
      }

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
