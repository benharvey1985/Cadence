import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { Q } from '@nozbe/watermelondb';
import { database, WorkoutLog } from '../../src/db';
import { syncDatabase } from '../../src/db/sync';
import { useOfflineStatus } from '../_layout';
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

// Standard race distances for PRs (km)
const PR_DISTANCES = [5, 10, 21.0975, 42.195];

function computePace(distanceKm: number, durationMinutes: number): number {
  if (distanceKm <= 0) return 0;
  return durationMinutes / distanceKm;
}

async function fetchDashboardData(): Promise<DashboardData | null> {
  // Get all workout logs from local DB
  const allLogs = await database.get<WorkoutLog>('workout_logs').query().fetch();

  if (allLogs.length === 0) {
    return null;
  }

  // Convert raw records to usable data
  const logs = allLogs.map((log) => ({
    id: log.id,
    date: log.date,
    distanceKm: Number(log.distanceKm),
    durationMinutes: log.durationMinutes,
    perceivedEffort: log.perceivedEffort ?? null,
    notes: log.notes ?? null,
    heartRateAvg: log.heartRateAvg ?? null,
    heartRateMax: log.heartRateMax ?? null,
    elevationGain: log.elevationGain ?? null,
    temperature: log.temperature ?? null,
    weatherConditions: log.weatherConditions ?? null,
    routeName: log.routeName ?? null,
    shoes: log.shoes ?? null,
    pace: computePace(Number(log.distanceKm), log.durationMinutes),
  }));

  // Sort by date descending for most operations
  logs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Monthly mileage
  const monthMap = new Map<string, { totalDistance: number; runCount: number }>();
  for (const log of logs) {
    const month = log.date.slice(0, 7); // YYYY-MM
    const existing = monthMap.get(month) || { totalDistance: 0, runCount: 0 };
    existing.totalDistance += log.distanceKm;
    existing.runCount += 1;
    monthMap.set(month, existing);
  }
  const monthlyMileage: MonthlyMileageItem[] = Array.from(monthMap.entries())
    .map(([month, data]) => ({
      month,
      totalDistance: Math.round(data.totalDistance * 100) / 100,
      runCount: data.runCount,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  // Weekly pace trend
  const weekMap = new Map<string, { totalPace: number; count: number }>();
  for (const log of logs) {
    const date = new Date(log.date);
    const weekStart = new Date(date);
    weekStart.setDate(date.getDate() - date.getDay());
    const weekKey = weekStart.toISOString().slice(0, 10);
    const existing = weekMap.get(weekKey) || { totalPace: 0, count: 0 };
    existing.totalPace += log.pace;
    existing.count += 1;
    weekMap.set(weekKey, existing);
  }
  const paceTrend: PaceTrendItem[] = Array.from(weekMap.entries())
    .map(([week, data]) => ({
      week,
      avgPace: Math.round((data.totalPace / data.count) * 100) / 100,
      runCount: data.count,
    }))
    .sort((a, b) => a.week.localeCompare(b.week));

  // Current streak (consecutive days with at least one run)
  let currentStreak = 0;
  if (logs.length > 0) {
    const sorted = [...logs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const uniqueDates = [...new Set(sorted.map((l) => l.date))].sort().reverse();

    // Check if there's a run today or yesterday to start streak
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    const streakStartIndex = uniqueDates.includes(today)
      ? uniqueDates.indexOf(today)
      : uniqueDates.includes(yesterday)
        ? uniqueDates.indexOf(yesterday)
        : -1;

    if (streakStartIndex >= 0) {
      currentStreak = 1;
      for (let i = streakStartIndex; i < uniqueDates.length - 1; i++) {
        const current = new Date(uniqueDates[i]);
        const next = new Date(uniqueDates[i + 1]);
        const diffDays = (current.getTime() - next.getTime()) / 86400000;
        if (Math.abs(diffDays - 1) <= 0.1) {
          currentStreak++;
        } else {
          break;
        }
      }
    }
  }

  // Recent activity (last 10)
  const recentActivity: RecentActivityItem[] = logs.slice(0, 10).map((log) => ({
    id: log.id,
    date: log.date,
    distanceKm: String(log.distanceKm),
    durationMinutes: log.durationMinutes,
    perceivedEffort: log.perceivedEffort,
    notes: log.notes,
    pace: log.pace,
    routeName: log.routeName,
  }));

  // Personal records (best pace for each standard distance within ±5%)
  const personalRecords: PersonalRecordItem[] = [];
  for (const targetDistance of PR_DISTANCES) {
    const minDist = targetDistance * 0.95;
    const maxDist = targetDistance * 1.05;
    const candidate = logs
      .filter((l) => l.distanceKm >= minDist && l.distanceKm <= maxDist)
      .sort((a, b) => a.pace - b.pace)[0];

    if (candidate) {
      personalRecords.push({
        targetDistance,
        distanceKm: String(candidate.distanceKm),
        durationMinutes: candidate.durationMinutes,
        pace: Math.round(candidate.pace * 100) / 100,
        date: candidate.date,
      });
    }
  }

  // Weekly total (this week)
  const thisWeekStart = new Date();
  thisWeekStart.setDate(thisWeekStart.getDate() - thisWeekStart.getDay());
  const thisWeekStartStr = thisWeekStart.toISOString().slice(0, 10);
  const weeklyTotal = logs
    .filter((l) => l.date >= thisWeekStartStr)
    .reduce((sum, l) => sum + l.distanceKm, 0);

  return {
    monthlyMileage,
    paceTrend,
    currentStreak,
    recentActivity,
    personalRecords,
    weeklyTotal: Math.round(weeklyTotal * 100) / 100,
  };
}

export default function DashboardScreen() {
  const { isOnline, triggerSync } = useOfflineStatus();

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (quiet = false) => {
    if (!quiet) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const data = await fetchDashboardData();
      setDashboardData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setIsLoading(false);
      setIsRefetching(false);
    }
  }, []);

  // Load on mount
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Sync on mount if online
  useEffect(() => {
    if (isOnline) {
      triggerSync().then(() => {
        loadData(true);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  const handleRefresh = useCallback(async () => {
    setIsRefetching(true);
    if (isOnline) {
      await triggerSync();
    }
    await loadData(true);
  }, [isOnline, triggerSync, loadData]);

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
          onPress={handleRefresh}
        >
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!dashboardData) {
    // No data yet — show empty state with sync prompt
    return (
      <ScrollView
        style={styles.container}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} />
        }
      >
        {!isOnline && (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineBannerText}>Offline — data may not be current</Text>
          </View>
        )}
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>No workout data yet.</Text>
          <Text style={styles.stateText}>
            Start logging your runs to see dashboard metrics.
          </Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} />
      }
    >
      {/* Offline indicator */}
      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>Offline — data may not be current</Text>
        </View>
      )}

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
  offlineBanner: {
    backgroundColor: '#fef3c7',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#fcd34d',
  },
  offlineBannerText: {
    fontSize: 13,
    color: '#92400e',
    textAlign: 'center',
    fontWeight: '500',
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
  stateText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 8,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#111827',
    fontWeight: '600',
    marginBottom: 4,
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
