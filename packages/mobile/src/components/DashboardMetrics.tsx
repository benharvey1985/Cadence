import { View, Text, StyleSheet } from 'react-native';

interface DashboardMetricsProps {
  monthlyTotal: number;
  currentStreak: number;
  weeklyTotal: number;
}

export function DashboardMetrics({
  monthlyTotal,
  currentStreak,
  weeklyTotal,
}: DashboardMetricsProps) {
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.label}>Monthly</Text>
        <Text style={styles.value}>{monthlyTotal.toFixed(1)}</Text>
        <Text style={styles.unit}>km</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Streak</Text>
        <Text style={styles.value}>{currentStreak}</Text>
        <Text style={styles.unit}>days</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>This Week</Text>
        <Text style={styles.value}>{weeklyTotal.toFixed(1)}</Text>
        <Text style={styles.unit}>km</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  card: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  label: {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  value: {
    fontSize: 28,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 34,
  },
  unit: {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: '400',
    marginTop: 2,
  },
});
