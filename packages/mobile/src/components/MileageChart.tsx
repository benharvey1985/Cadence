import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { format } from 'date-fns';
import {
  VictoryChart,
  VictoryBar,
  VictoryAxis,
  VictoryTheme,
  VictoryContainer,
} from 'victory-native';

interface MileageData {
  month: string;
  totalDistance: number;
  runCount: number;
}

interface MileageChartProps {
  data: MileageData[];
}

function formatMonth(month: string): string {
  try {
    const [year, m] = month.split('-');
    const date = new Date(parseInt(year), parseInt(m) - 1, 1);
    return format(date, 'MMM');
  } catch {
    return month;
  }
}

export function MileageChart({ data }: MileageChartProps) {
  const currentMonth = format(new Date(), 'yyyy-MM');
  const screenWidth = Dimensions.get('window').width;

  if (data.length === 0) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Monthly Mileage</Text>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No mileage data yet. Log your first workout to see your progress.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Monthly Mileage</Text>
      <VictoryChart
        theme={VictoryTheme.material}
        width={screenWidth - 48}
        height={220}
        domainPadding={{ x: 12 }}
        containerComponent={<VictoryContainer />}
      >
        <VictoryAxis
          tickFormat={(tick: string) => formatMonth(tick)}
          style={{
            tickLabels: { fontSize: 10, padding: 4 },
            axis: { stroke: '#e5e7eb' },
          }}
        />
        <VictoryAxis
          dependentAxis
          tickFormat={(tick: number) => `${tick}`}
          style={{
            tickLabels: { fontSize: 10, padding: 4 },
            axis: { stroke: '#e5e7eb' },
          }}
        />
        <VictoryBar
          data={data}
          x="month"
          y="totalDistance"
          barWidth={20}
          cornerRadius={{ top: 4 }}
          style={{
            data: {
              fill: ({ datum }: { datum: MileageData }) =>
                datum.month === currentMonth ? '#2563eb' : '#93c5fd',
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
