import { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../src/api/client';
import { DashboardMetrics } from '../../src/components/DashboardMetrics';
import { PRCard } from '../../src/components/PRCard';
import { MileageChart } from '../../src/components/MileageChart';
import { PaceTrendChart } from '../../src/components/PaceTrendChart';
import { RecentActivity } from '../../src/components/RecentActivity';

interface MonthlyMileageItem {
  month: string;
  totalDistance: number;
  runCount: number;
}

interface PaceTrendItem {
  week: string;
  avgPace: number;
  runCount: number;
}

interface RecentActivityItem {
  id: string;
  date: string;
  distanceKm: string;
  durationMinutes: number;
  perceivedEffort: number | null;
  notes: string | null;
  pace: number;
  routeName: string | null;
}

interface PersonalRecordItem {
  targetDistance: number;
  distanceKm: string;
  durationMinutes: number;
  pace: number;
  date: string;
}

interface DashboardData {
  monthlyMileage: MonthlyMileageItem[];
  paceTrend: PaceTrendItem[];
  currentStreak: number;
  recentActivity: RecentActivityItem[];
  personalRecords: PersonalRecordItem[];
  weeklyTotal: number;
}

export default function DashboardScreen() {
  const {
    data: dashboardData,
    isLoading,
    error,
    refetch,
    isRefetching,
  } = useQuery<DashboardData>({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const response = await api.get<DashboardData>('/dashboard');
      return response.data;
    },
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });

  const totalMonthlyMileage =
    dashboardData && dashboardData.monthlyMileage.length > 0
      ? dashboardData.monthlyMileage[dashboardData.monthlyMileage.length - 1]
          .totalDistance
      : 0;

  if (isLoading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.loadingText}>Loading dashboard...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centerState}>
        <Text style={styles.errorText}>Failed to load dashboard data.</Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => refetch()}
        >
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!dashboardData) {
    return null;
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={refetch} />
      }
    >
      <DashboardMetrics
        monthlyTotal={totalMonthlyMileage}
        currentStreak={dashboardData.currentStreak}
        weeklyTotal={dashboardData.weeklyTotal}
      />

      <PRCard personalRecords={dashboardData.personalRecords} />

      <MileageChart data={dashboardData.monthlyMileage} />

      <PaceTrendChart data={dashboardData.paceTrend} />

      <RecentActivity activities={dashboardData.recentActivity} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f9fafb',
  },
  loadingText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#dc2626',
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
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
