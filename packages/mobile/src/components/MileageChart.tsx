import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { format } from 'date-fns';
import { CartesianChart, Bar } from 'victory-native';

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

  const chartData = data.map((d) => ({
    label: formatMonth(d.month),
    value: d.totalDistance,
    isCurrent: d.month === currentMonth,
  }));

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Monthly Mileage</Text>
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
          {({ points, chartBounds }) => (
            <Bar
              points={points.value}
              chartBounds={chartBounds}
              barWidth={20}
              color="#93c5fd"
              animate={{ type: 'timing', duration: 500 }}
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
