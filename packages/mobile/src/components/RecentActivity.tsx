import { View, Text, StyleSheet } from 'react-native';
import { format } from 'date-fns';
import { useRouter } from 'expo-router';

interface ActivityItem {
  id: string;
  date: string;
  distanceKm: string;
  durationMinutes: number;
  perceivedEffort: number | null;
  notes: string | null;
  pace: number;
  routeName: string | null;
}

interface RecentActivityProps {
  activities: ActivityItem[];
}

function formatPace(pace: number): string {
  const minutes = Math.floor(pace);
  const seconds = Math.round((pace % 1) * 60)
    .toString()
    .padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function RecentActivity({ activities }: RecentActivityProps) {
  const router = useRouter();

  if (activities.length === 0) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recent Activity</Text>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No recent workouts yet. Log your first workout to get started.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Recent Activity</Text>
      {activities.slice(0, 10).map((activity) => (
        <View key={activity.id} style={styles.item}>
          <View style={styles.itemLeft}>
            <Text style={styles.dateText}>
              {format(new Date(activity.date), 'MMM d')}
            </Text>
            <Text style={styles.distanceText}>
              {Number(activity.distanceKm).toFixed(1)} km
            </Text>
            {activity.routeName && (
              <Text style={styles.metaText}>{activity.routeName}</Text>
            )}
            {activity.notes && (
              <Text style={styles.notesText} numberOfLines={1}>
                {activity.notes}
              </Text>
            )}
          </View>
          <View style={styles.itemRight}>
            <Text style={styles.durationText}>
              {activity.durationMinutes} min
            </Text>
            <Text style={styles.paceText}>
              {formatPace(activity.pace)} /km
            </Text>
            {activity.perceivedEffort !== null && (
              <Text style={styles.metaText}>
                RPE: {activity.perceivedEffort}/10
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 12,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  itemLeft: {
    flex: 1,
  },
  dateText: {
    fontSize: 12,
    color: '#9ca3af',
    fontWeight: '500',
  },
  distanceText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  notesText: {
    fontSize: 12,
    color: '#9ca3af',
    fontStyle: 'italic',
    marginTop: 2,
  },
  itemRight: {
    alignItems: 'flex-end',
  },
  durationText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#111827',
  },
  paceText: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  emptyState: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: '#9ca3af',
    textAlign: 'center',
  },
});
