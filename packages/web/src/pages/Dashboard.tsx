import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { api } from '../api/client';
import { DashboardMetrics } from '../components/DashboardMetrics';
import { MileageChart } from '../components/MileageChart';
import { PaceTrendChart } from '../components/PaceTrendChart';
import { RecentActivity } from '../components/RecentActivity';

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

function formatPace(pace: number): string {
  const minutes = Math.floor(pace);
  const seconds = (pace % 1 * 60).toFixed(0).padStart(2, '0');
  return `${minutes}:${seconds} min/km`;
}

function formatPRDate(dateStr: string): string {
  try {
    return format(new Date(dateStr), 'MMM d, yyyy');
  } catch {
    return dateStr;
  }
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '20px',
};

const loadingStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '64px',
  color: 'var(--color-gray-600)',
  fontSize: '18px',
};

const errorStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '24px',
  color: '#dc2626',
  background: '#fef2f2',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
};

const prSectionStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
};

const prTitleStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  marginBottom: '12px',
};

const prGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, 1fr)',
  gap: '12px',
};

const prCardStyle: React.CSSProperties = {
  padding: '12px',
  background: 'var(--color-gray-50)',
  borderRadius: 'var(--radius-md)',
  textAlign: 'center',
};

const prDistanceLabelStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
  fontWeight: 500,
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  marginBottom: '4px',
};

const prValueStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 700,
  color: 'var(--color-gray-900)',
};

const prDateStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--color-gray-400)',
  marginTop: '2px',
};

const prEmptyStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: 400,
  color: 'var(--color-gray-400)',
};

function getPRLabel(targetDistance: number): string {
  if (targetDistance === 5) return '5K';
  if (targetDistance === 10) return '10K';
  if (targetDistance === 21.1) return 'Half Marathon';
  if (targetDistance === 42.2) return 'Marathon';
  return `${targetDistance}K`;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchDashboard() {
      setLoading(true);
      setError(null);
      try {
        const response = await api.get<DashboardData>('/dashboard');
        if (!cancelled) {
          setData(response.data);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err && typeof err === 'object' && 'message' in err
              ? (err as { message: string }).message
              : 'Failed to load dashboard data';
          setError(msg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchDashboard();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleBarClick = (month: string) => {
    setSelectedMonth((prev) => (prev === month ? null : month));
  };

  if (loading) {
    return <div style={loadingStyle}>Loading dashboard...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  if (!data) {
    return null;
  }

  // Compute total monthly mileage from the most recent month's data
  const totalMonthlyMileage =
    data.monthlyMileage.length > 0
      ? data.monthlyMileage[data.monthlyMileage.length - 1].totalDistance
      : 0;

  // Standard PR distances
  const standardDistances = [5, 10, 21.1, 42.2];

  return (
    <div style={containerStyle}>
      <DashboardMetrics
        monthlyTotal={totalMonthlyMileage}
        currentStreak={data.currentStreak}
        weeklyTotal={data.weeklyTotal}
      />

      <div style={prSectionStyle}>
        <div style={prTitleStyle}>Personal Records</div>
        <div style={prGridStyle}>
          {standardDistances.map((dist) => {
            const pr = data.personalRecords.find((r) => r.targetDistance === dist);
            return (
              <div key={dist} style={prCardStyle}>
                <div style={prDistanceLabelStyle}>{getPRLabel(dist)}</div>
                {pr ? (
                  <>
                    <div style={prValueStyle}>{formatPace(pr.pace)}</div>
                    <div style={prDateStyle}>{formatPRDate(pr.date)}</div>
                  </>
                ) : (
                  <div style={prEmptyStyle}>—</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <MileageChart
        data={data.monthlyMileage}
        onBarClick={handleBarClick}
        selectedMonth={selectedMonth}
      />

      <PaceTrendChart data={data.paceTrend} />

      <RecentActivity activities={data.recentActivity} />
    </div>
  );
}
