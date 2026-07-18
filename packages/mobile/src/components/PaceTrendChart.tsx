import { View, Text, StyleSheet, Dimensions } from 'react-native';
import {
  VictoryChart,
  VictoryLine,
  VictoryAxis,
  VictoryTheme,
  VictoryContainer,
} from 'victory-native';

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
  const screenWidth = Dimensions.get('window').width;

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

  // Compute domain with padding
  const paces = data.map((d) => d.avgPace);
  const minPace = Math.min(...paces);
  const maxPace = Math.max(...paces);
  const padding = Math.max((maxPace - minPace) * 0.2, 0.5);

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        Pace Trend (10-Week Rolling Average)
      </Text>
      <VictoryChart
        theme={VictoryTheme.material}
        width={screenWidth - 48}
        height={220}
        domainPadding={{ x: 12 }}
        containerComponent={<VictoryContainer />}
      >
        <VictoryAxis
          tickFormat={(tick: string) => formatWeek(tick)}
          style={{
            tickLabels: { fontSize: 10, padding: 4 },
            axis: { stroke: '#e5e7eb' },
          }}
        />
        <VictoryAxis
          dependentAxis
          reversed
          domain={[minPace - padding, maxPace + padding]}
          tickFormat={(tick: number) => tick.toFixed(1)}
          style={{
            tickLabels: { fontSize: 10, padding: 4 },
            axis: { stroke: '#e5e7eb' },
          }}
        />
        <VictoryLine
          data={data}
          x="week"
          y="avgPace"
          style={{
            data: {
              stroke: '#2563eb',
              strokeWidth: 2,
            },
          }}
          animate={{
            duration: 500,
            onLoad: { duration: 300 },
          }}
        />
      </VictoryChart>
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
