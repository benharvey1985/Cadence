import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { CartesianChart, Line } from 'victory-native';

interface PaceTrendData {
  week: string;
  avgPace: number;
  runCount: number;
}

interface PaceTrendChartProps {
  data: PaceTrendData[];
}

function formatWeek(week: string): string {
  try {
    const [, weekNum] = week.split('-W');
    return `W${weekNum}`;
  } catch {
    return week;
  }
}

export function PaceTrendChart({ data }: PaceTrendChartProps) {
  if (data.length === 0) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          Pace Trend (10-Week Rolling Average)
        </Text>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No pace data yet. Log more workouts to see trends.
          </Text>
        </View>
      </View>
    );
  }

  const chartData = data.map((d) => ({
    label: formatWeek(d.week),
    value: d.avgPace,
  }));

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        Pace Trend (10-Week Rolling Average)
      </Text>
      <View style={styles.chartContainer}>
        <CartesianChart
          data={chartData}
          xKey="label"
          yKeys={['value']}
          domainPadding={{ left: 12, right: 12, top: 16, bottom: 12 }}
          xAxis={{
            lineColor: '#e5e7eb',
            lineWidth: 1,
            tickCount: chartData.length,
            labelColor: '#6b7280',
            labelOffset: 4,
          }}
          yAxis={[
            {
              lineColor: '#e5e7eb',
              lineWidth: 0,
              labelColor: '#6b7280',
              labelOffset: 4,
            },
          ]}
        >
          {({ points }) => (
            <Line
              points={points.value}
              color="#2563eb"
              strokeWidth={2}
              animate={{ type: 'timing', duration: 500 }}
              curveType="natural"
            />
          )}
        </CartesianChart>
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
  chartContainer: {
    height: 220,
    width: '100%',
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
