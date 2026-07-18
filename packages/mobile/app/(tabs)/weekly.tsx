import { useState, useCallback } from 'react';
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
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { api } from '../../src/api/client';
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

export default function WeeklyScreen() {
  const today = new Date();
  const [currentWeekStart, setCurrentWeekStart] = useState(() =>
    startOfWeek(today, { weekStartsOn: 0 }),
  );
  const router = useRouter();

  const weekStartStr = format(currentWeekStart, 'yyyy-MM-dd');

  const {
    data: weeklyData,
    isLoading,
    error,
    refetch,
    isRefetching,
  } = useQuery<WeeklyData>({
    queryKey: ['weekly', weekStartStr],
    queryFn: async () => {
      const response = await api.get<WeeklyData>(`/workouts/weekly?date=${weekStartStr}`);
      return response.data;
    },
  });

  const handlePrevWeek = useCallback(() => {
    setCurrentWeekStart((prev) => subWeeks(prev, 1));
  }, []);

  const handleNextWeek = useCallback(() => {
    setCurrentWeekStart((prev) => addWeeks(prev, 1));
  }, []);

  const handleWorkoutLogged = useCallback(() => {
    refetch();
  }, [refetch]);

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
        <RefreshControl refreshing={isRefetching} onRefresh={refetch} />
      }
    >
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
      {error && (
        <View style={styles.errorState}>
          <Text style={styles.errorText}>
            Failed to load weekly data. Pull down to retry.
          </Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => refetch()}>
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
