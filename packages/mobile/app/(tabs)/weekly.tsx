import { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { startOfWeek, addWeeks, subWeeks, format } from 'date-fns';
import { useRouter } from 'expo-router';
import { Q } from '@nozbe/watermelondb';
import { database, Plan, PlanWeek as PlanWeekModel, PlanWorkout, WorkoutLog } from '../../src/db';
import { syncDatabase } from '../../src/db/sync';
import { useOfflineStatus } from '../_layout';
import { WeekGrid } from '../../src/components/WeekGrid';

interface WorkoutActual {
  id: string;
  date: string;
  distanceKm: string;
  durationMinutes: number;
  perceivedEffort: number | null;
  notes: string | null;
}

interface Workout {
  id: string;
  dayIndex: number;
  workoutType: string;
  description: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  paceTarget: string | null;
  status: 'planned' | 'logged';
  actual: WorkoutActual | null;
}

interface WeeklyData {
  weekStart: string;
  weekEnd: string;
  weekNumber: number | null;
  phase: string | null;
  days: Workout[];
  freeFormDays: unknown[];
}

async function fetchWeeklyData(weekStart: Date): Promise<WeeklyData> {
  const weekStartISO = weekStart.toISOString();
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  weekEnd.setHours(23, 59, 59, 999);

  const fmtWeekStart = format(weekStart, 'yyyy-MM-dd');
  const fmtWeekEnd = format(weekEnd, 'yyyy-MM-dd');

  // Get active plan from local DB
  const plans = await database.get<Plan>('plans').query(
    Q.where('status', 'active'),
  ).fetch();

  const activePlan = plans.length > 0 ? plans[0] : null;

  if (!activePlan) {
    // No active plan — return free-form logs only
    const freeFormLogs = await database.get<WorkoutLog>('workout_logs').query(
      Q.and(
        Q.where('planWorkoutId', null),
        Q.where('date', Q.between(fmtWeekStart as any, fmtWeekEnd as any)),
      ),
    ).fetch();

    return {
      weekStart: weekStartISO,
      weekEnd: weekEnd.toISOString(),
      weekNumber: null,
      phase: null,
      days: [],
      freeFormDays: freeFormLogs.map((log) => log._raw as any),
    };
  }

  // Calculate week number relative to plan start
  const planCreatedAt = new Date((activePlan as any).createdAt);
  const msDiff = weekStart.getTime() - planCreatedAt.getTime();
  const weekNumber = Math.floor(msDiff / (7 * 24 * 60 * 60 * 1000)) + 1;

  // Find the plan week for this week number
  const planWeeks = await database.get<PlanWeekModel>('plan_weeks').query(
    Q.and(
      Q.where('planId', activePlan.id),
      Q.where('weekNumber', weekNumber),
    ),
  ).fetch();

  const planWeek = planWeeks.length > 0 ? planWeeks[0] : null;

  if (!planWeek) {
    // Week outside plan range
    const freeFormLogs = await database.get<WorkoutLog>('workout_logs').query(
      Q.and(
        Q.where('planWorkoutId', null),
        Q.where('date', Q.between(fmtWeekStart as any, fmtWeekEnd as any)),
      ),
    ).fetch();

    return {
      weekStart: weekStartISO,
      weekEnd: weekEnd.toISOString(),
      weekNumber,
      phase: null,
      days: [],
      freeFormDays: freeFormLogs.map((log) => log._raw as any),
    };
  }

  // Get plan workouts for this week
  const weekWorkouts = await database.get<PlanWorkout>('plan_workouts').query(
    Q.where('planWeekId', planWeek.id),
    Q.sortBy('dayIndex', 'asc'),
  ).fetch();

  // Get workout logs linked to these plan workouts
  const planWorkoutIds = weekWorkouts.map((wo) => wo.id);
  const logs = planWorkoutIds.length > 0
    ? await database.get<WorkoutLog>('workout_logs').query(
        Q.where('planWorkoutId', Q.oneOf(planWorkoutIds)),
      ).fetch()
    : [];

  // Build a map of planWorkoutId → workoutLog
  const logMap = new Map<string, WorkoutLog>();
  for (const log of logs) {
    if (log.planWorkoutId) {
      logMap.set(log.planWorkoutId, log);
    }
  }

  // Build days array
  const days: Workout[] = weekWorkouts.map((wo) => {
    const actual = logMap.get(wo.id);
    return {
      id: wo.id,
      dayIndex: wo.dayIndex,
      workoutType: wo.workoutType,
      description: wo.description || '',
      distanceKm: wo.distanceKm != null ? String(wo.distanceKm) : null,
      durationMinutes: wo.durationMinutes ?? null,
      paceTarget: wo.paceTarget ?? null,
      status: actual ? 'logged' : 'planned',
      actual: actual ? {
        id: actual.id,
        date: actual.date,
        distanceKm: String(actual.distanceKm),
        durationMinutes: actual.durationMinutes,
        perceivedEffort: actual.perceivedEffort ?? null,
        notes: actual.notes ?? null,
      } : null,
    };
  });

  // Free-form logs for this week
  const freeFormLogs = await database.get<WorkoutLog>('workout_logs').query(
    Q.and(
      Q.where('planWorkoutId', null),
      Q.where('date', Q.between(fmtWeekStart as any, fmtWeekEnd as any)),
    ),
  ).fetch();

  return {
    weekStart: weekStartISO,
    weekEnd: weekEnd.toISOString(),
    weekNumber,
    phase: planWeek.phase,
    days,
    freeFormDays: freeFormLogs.map((log) => log._raw as any),
  };
}

export default function WeeklyScreen() {
  const today = new Date();
  const [currentWeekStart, setCurrentWeekStart] = useState(() =>
    startOfWeek(today, { weekStartsOn: 0 }),
  );
  const router = useRouter();
  const { isOnline, triggerSync } = useOfflineStatus();

  const [weeklyData, setWeeklyData] = useState<WeeklyData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (weekStart: Date, quiet = false) => {
    if (!quiet) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const data = await fetchWeeklyData(weekStart);
      setWeeklyData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load weekly data');
    } finally {
      setIsLoading(false);
      setIsRefetching(false);
    }
  }, []);

  // Load data when week changes
  useEffect(() => {
    loadData(currentWeekStart);
  }, [currentWeekStart, loadData]);

  // Sync on mount if online
  useEffect(() => {
    if (isOnline) {
      triggerSync().then(() => {
        loadData(currentWeekStart, true);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  const handlePrevWeek = useCallback(() => {
    setCurrentWeekStart((prev) => subWeeks(prev, 1));
  }, []);

  const handleNextWeek = useCallback(() => {
    setCurrentWeekStart((prev) => addWeeks(prev, 1));
  }, []);

  const handleRefresh = useCallback(async () => {
    setIsRefetching(true);
    if (isOnline) {
      await triggerSync();
    }
    await loadData(currentWeekStart, true);
  }, [currentWeekStart, isOnline, triggerSync, loadData]);

  const handleWorkoutLogged = useCallback(() => {
    loadData(currentWeekStart, true);
  }, [currentWeekStart, loadData]);

  const handleNavigateToLog = useCallback(
    (planWorkoutId: string) => {
      router.push({
        pathname: '/(tabs)/log',
        params: { planWorkoutId },
      });
    },
    [router],
  );

  const weekEnd = new Date(currentWeekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const weekLabel = `${format(currentWeekStart, 'MMM d')} - ${format(weekEnd, 'MMM d, yyyy')}`;

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} />
      }
    >
      {/* Offline indicator */}
      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>Offline — data may not be current</Text>
        </View>
      )}

      {/* Week Picker */}
      <View style={styles.weekPicker}>
        <TouchableOpacity onPress={handlePrevWeek} style={styles.arrowButton}>
          <Text style={styles.arrowText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.weekLabelContainer}>
          <Text style={styles.weekLabel}>{weekLabel}</Text>
          {weeklyData?.phase && (
            <Text style={styles.phaseLabel}>{weeklyData.phase}</Text>
          )}
          {weeklyData?.weekNumber && (
            <Text style={styles.weekNumber}>Week {weeklyData.weekNumber}</Text>
          )}
        </View>
        <TouchableOpacity onPress={handleNextWeek} style={styles.arrowButton}>
          <Text style={styles.arrowText}>›</Text>
        </TouchableOpacity>
      </View>

      {/* Loading State */}
      {isLoading && (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#2563eb" />
          <Text style={styles.stateText}>Loading...</Text>
        </View>
      )}

      {/* Error State */}
      {!isLoading && error && (
        <View style={styles.errorState}>
          <Text style={styles.errorText}>
            {error}. Pull down to retry.
          </Text>
          <TouchableOpacity style={styles.retryButton} onPress={handleRefresh}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Weekly Grid */}
      {!isLoading && !error && weeklyData && (
        <WeekGrid
          days={weeklyData.days}
          weekStart={currentWeekStart}
          onWorkoutLogged={handleWorkoutLogged}
          onNavigateToLog={handleNavigateToLog}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  offlineBanner: {
    backgroundColor: '#fef3c7',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#fcd34d',
  },
  offlineBannerText: {
    fontSize: 13,
    color: '#92400e',
    textAlign: 'center',
    fontWeight: '500',
  },
  weekPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  arrowButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrowText: {
    fontSize: 24,
    color: '#374151',
    fontWeight: '600',
  },
  weekLabelContainer: {
    alignItems: 'center',
  },
  weekLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  phaseLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  weekNumber: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 80,
  },
  stateText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 12,
  },
  errorState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 80,
    paddingHorizontal: 24,
  },
  errorText: {
    fontSize: 14,
    color: '#dc2626',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 16,
    backgroundColor: '#2563eb',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
});
