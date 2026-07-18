import { View, StyleSheet, ScrollView } from 'react-native';
import { DayCard } from './DayCard';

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

interface WeekGridProps {
  days: Workout[];
  weekStart: Date;
  onWorkoutLogged?: () => void;
  onNavigateToLog?: (planWorkoutId: string) => void;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function WeekGrid({
  days,
  weekStart,
  onWorkoutLogged,
  onNavigateToLog,
}: WeekGridProps) {
  // Build a lookup map of workouts by dayIndex
  const workoutsByDayIndex = new Map<number, Workout[]>();
  for (const workout of days) {
    const existing = workoutsByDayIndex.get(workout.dayIndex) || [];
    existing.push(workout);
    workoutsByDayIndex.set(workout.dayIndex, existing);
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.grid}>
        {DAY_NAMES.map((dayName, index) => {
          const cellDate = new Date(weekStart);
          cellDate.setDate(cellDate.getDate() + index);
          const cellWorkouts = workoutsByDayIndex.get(index) || [];

          return (
            <DayCard
              key={index}
              dayName={dayName}
              date={cellDate}
              workouts={cellWorkouts}
              onWorkoutLogged={onWorkoutLogged}
              onNavigateToLog={onNavigateToLog}
            />
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minWidth: '100%',
  },
});
