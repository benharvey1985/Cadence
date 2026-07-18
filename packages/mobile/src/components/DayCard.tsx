import { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { format } from 'date-fns';
import { api } from '../api/client';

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

interface DayCardProps {
  dayName: string;
  date: Date;
  workouts: Workout[];
  onWorkoutLogged?: () => void;
  onNavigateToLog?: (planWorkoutId: string) => void;
}

export function DayCard({
  dayName,
  date,
  workouts,
  onWorkoutLogged,
  onNavigateToLog,
}: DayCardProps) {
  const [loggingIds, setLoggingIds] = useState<Set<string>>(new Set());
  const dateStr = format(date, 'yyyy-MM-dd');
  const isToday = format(new Date(), 'yyyy-MM-dd') === dateStr;

  const handleQuickDone = useCallback(
    async (workout: Workout) => {
      setLoggingIds((prev) => new Set(prev).add(workout.id));
      try {
        await api.post('/workouts', {
          planWorkoutId: workout.id,
          date: dateStr,
          distanceKm: Number(workout.distanceKm) || 0,
          durationMinutes: workout.durationMinutes || 0,
        });
        onWorkoutLogged?.();
      } catch {
        // Silently fail — user can retry
      } finally {
        setLoggingIds((prev) => {
          const next = new Set(prev);
          next.delete(workout.id);
          return next;
        });
      }
    },
    [dateStr, onWorkoutLogged],
  );

  const handleSkip = useCallback(
    async (workout: Workout) => {
      setLoggingIds((prev) => new Set(prev).add(workout.id));
      try {
        await api.post('/workouts', {
          planWorkoutId: workout.id,
          date: dateStr,
          distanceKm: 0,
          durationMinutes: 0,
          skipped: true,
        });
        onWorkoutLogged?.();
      } catch {
        // Silently fail
      } finally {
        setLoggingIds((prev) => {
          const next = new Set(prev);
          next.delete(workout.id);
          return next;
        });
      }
    },
    [dateStr, onWorkoutLogged],
  );

  return (
    <View style={[styles.card, isToday && styles.todayCard]}>
      <View style={styles.header}>
        <Text style={[styles.dayName, isToday && styles.todayText]}>
          {dayName}
        </Text>
        <Text style={[styles.dayNumber, isToday && styles.todayText]}>
          {format(date, 'd')}
        </Text>
      </View>

      <View style={styles.workoutList}>
        {workouts.length === 0 && (
          <Text style={styles.emptyText}>Rest day</Text>
        )}

        {workouts.map((workout) => {
          const isLogged = workout.status === 'logged';
          const isSkipped =
            workout.actual?.distanceKm === '0' &&
            workout.actual?.durationMinutes === 0;
          const isLogging = loggingIds.has(workout.id);

          return (
            <TouchableOpacity
              key={workout.id}
              style={[
                styles.workoutItem,
                isLogged && styles.loggedItem,
                isSkipped && styles.skippedItem,
              ]}
              onPress={() => {
                if (!isLogged && !isSkipped && onNavigateToLog) {
                  onNavigateToLog(workout.id);
                }
              }}
              disabled={isLogged || isSkipped || !onNavigateToLog}
            >
              <View style={styles.workoutHeader}>
                <Text
                  style={[
                    styles.workoutType,
                    isSkipped && styles.skippedText,
                  ]}
                >
                  {workout.workoutType}
                </Text>
                {isLogging && (
                  <ActivityIndicator size="small" color="#2563eb" />
                )}
              </View>

              {workout.description && (
                <Text
                  style={[styles.description, isSkipped && styles.skippedText]}
                  numberOfLines={1}
                >
                  {workout.description}
                </Text>
              )}

              <View style={styles.metaRow}>
                {workout.distanceKm && (
                  <Text
                    style={[
                      styles.meta,
                      isSkipped && styles.skippedText,
                    ]}
                  >
                    {workout.distanceKm} km
                  </Text>
                )}
                {workout.durationMinutes && (
                  <Text
                    style={[
                      styles.meta,
                      isSkipped && styles.skippedText,
                    ]}
                  >
                    {workout.durationMinutes} min
                  </Text>
                )}
              </View>

              {isLogged && workout.actual && (
                <Text style={styles.actualText}>
                  ✓ {workout.actual.distanceKm} km /{' '}
                  {workout.actual.durationMinutes} min
                </Text>
              )}

              {!isLogged && !isSkipped && (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={styles.doneButton}
                    onPress={() => handleQuickDone(workout)}
                    disabled={isLogging}
                  >
                    <Text style={styles.doneButtonText}>Done</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.skipButton}
                    onPress={() => handleSkip(workout)}
                    disabled={isLogging}
                  >
                    <Text style={styles.skipButtonText}>Skip</Text>
                  </TouchableOpacity>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    minHeight: 140,
  },
  todayCard: {
    borderColor: '#2563eb',
    borderWidth: 2,
    backgroundColor: '#eff6ff',
  },
  header: {
    padding: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    alignItems: 'center',
  },
  dayName: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: '#6b7280',
  },
  dayNumber: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  todayText: {
    color: '#2563eb',
  },
  workoutList: {
    padding: 6,
    gap: 4,
    flex: 1,
  },
  workoutItem: {
    backgroundColor: '#f3f4f6',
    borderRadius: 6,
    padding: 6,
    marginBottom: 4,
  },
  loggedItem: {
    backgroundColor: '#f0fdf4',
  },
  skippedItem: {
    opacity: 0.5,
  },
  workoutHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  workoutType: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: '#111827',
  },
  description: {
    fontSize: 10,
    color: '#6b7280',
    marginTop: 1,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  meta: {
    fontSize: 10,
    color: '#6b7280',
  },
  actualText: {
    fontSize: 10,
    color: '#16a34a',
    fontWeight: '600',
    marginTop: 2,
  },
  skippedText: {
    color: '#9ca3af',
    textDecorationLine: 'line-through',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  doneButton: {
    backgroundColor: '#16a34a',
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  doneButtonText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '600',
  },
  skipButton: {
    backgroundColor: '#e5e7eb',
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  skipButtonText: {
    color: '#6b7280',
    fontSize: 10,
  },
  emptyText: {
    fontSize: 10,
    color: '#9ca3af',
    textAlign: 'center',
    paddingVertical: 8,
  },
});
