import { View, Text, StyleSheet } from 'react-native';
import { format } from 'date-fns';

interface PersonalRecordItem {
  targetDistance: number;
  distanceKm: string;
  durationMinutes: number;
  pace: number;
  date: string;
}

interface PRCardProps {
  personalRecords: PersonalRecordItem[];
}

function formatPace(pace: number): string {
  const minutes = Math.floor(pace);
  const seconds = (pace % 1 * 60).toFixed(0).padStart(2, '0');
  return `${minutes}:${seconds} /km`;
}

function getPRLabel(targetDistance: number): string {
  if (targetDistance === 5) return '5K';
  if (targetDistance === 10) return '10K';
  if (targetDistance === 21.1) return 'Half';
  if (targetDistance === 42.2) return 'Marathon';
  return `${targetDistance}K`;
}

function formatPRDate(dateStr: string): string {
  try {
    return format(new Date(dateStr), 'MMM d, yyyy');
  } catch {
    return dateStr;
  }
}

const STANDARD_DISTANCES = [5, 10, 21.1, 42.2];

export function PRCard({ personalRecords }: PRCardProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Personal Records</Text>
      <View style={styles.grid}>
        {STANDARD_DISTANCES.map((dist) => {
          const pr = personalRecords.find(
            (r) => r.targetDistance === dist,
          );
          return (
            <View key={dist} style={styles.card}>
              <Text style={styles.distanceLabel}>
                {getPRLabel(dist)}
              </Text>
              {pr ? (
                <>
                  <Text style={styles.prValue}>{formatPace(pr.pace)}</Text>
                  <Text style={styles.prDate}>
                    {formatPRDate(pr.date)}
                  </Text>
                </>
              ) : (
                <Text style={styles.emptyValue}>—</Text>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 12,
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
  grid: {
    flexDirection: 'row',
    gap: 8,
  },
  card: {
    flex: 1,
    backgroundColor: '#f9fafb',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
  },
  distanceLabel: {
    fontSize: 11,
    color: '#9ca3af',
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  prValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  prDate: {
    fontSize: 10,
    color: '#9ca3af',
    marginTop: 2,
  },
  emptyValue: {
    fontSize: 18,
    fontWeight: '400',
    color: '#d1d5db',
  },
});
