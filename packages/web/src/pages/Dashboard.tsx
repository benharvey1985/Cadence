import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { DashboardMetrics } from '../components/DashboardMetrics';
import { MileageChart } from '../components/MileageChart';
import { MilestoneCelebrationStack } from '../components/MilestoneCelebrationStack';
import { PaceTrendChart } from '../components/PaceTrendChart';
import { RecentActivity } from '../components/RecentActivity';
import {
  Badge,
  Card,
  PageHeader,
  SectionHeading,
  primaryActionStyle,
  secondaryActionStyle,
} from '../components/ui';

type NumericValue = number | string;

interface MonthlyMileageItem {
  month: string;
  totalDistance: NumericValue;
  runCount: NumericValue;
}

interface PaceTrendItem {
  week: string;
  avgPace: NumericValue;
  runCount: NumericValue;
}

interface RecentActivityItem {
  id: string;
  date: string;
  distanceKm: string;
  durationMinutes: number;
  perceivedEffort: number | null;
  notes: string | null;
  pace: NumericValue;
  routeName: string | null;
}

interface PersonalRecordItem {
  targetDistance: number;
  distanceKm: string;
  durationMinutes: number;
  pace: NumericValue;
  date: string;
}

interface RawDashboardData {
  monthlyMileage: MonthlyMileageItem[];
  paceTrend: PaceTrendItem[];
  currentStreak: NumericValue;
  recentActivity: RecentActivityItem[];
  personalRecords: PersonalRecordItem[];
  weeklyTotal: NumericValue;
}

interface DashboardData {
  monthlyMileage: Array<Omit<MonthlyMileageItem, 'totalDistance' | 'runCount'> & {
    totalDistance: number;
    runCount: number;
  }>;
  paceTrend: Array<Omit<PaceTrendItem, 'avgPace' | 'runCount'> & {
    avgPace: number;
    runCount: number;
  }>;
  currentStreak: number;
  recentActivity: Array<Omit<RecentActivityItem, 'pace'> & { pace: number }>;
  personalRecords: Array<Omit<PersonalRecordItem, 'pace'> & { pace: number }>;
  weeklyTotal: number;
}

function normalizeDashboardData(data: RawDashboardData): DashboardData {
  return {
    monthlyMileage: data.monthlyMileage.map((item) => ({
      ...item,
      totalDistance: Number(item.totalDistance),
      runCount: Number(item.runCount),
    })),
    paceTrend: data.paceTrend.map((item) => ({
      ...item,
      avgPace: Number(item.avgPace),
      runCount: Number(item.runCount),
    })),
    currentStreak: Number(data.currentStreak),
    recentActivity: data.recentActivity.map((item) => ({
      ...item,
      pace: Number(item.pace),
    })),
    personalRecords: data.personalRecords.map((item) => ({
      ...item,
      pace: Number(item.pace),
    })),
    weeklyTotal: Number(data.weeklyTotal),
  };
}

function formatPace(pace: number): string {
  const minutes = Math.floor(pace);
  const seconds = Math.round((pace - minutes) * 60);
  return `${minutes}:${String(seconds).padStart(2, '0')} /km`;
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
  gap: '24px',
};

const loadingStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '64px',
  color: 'var(--color-gray-500)',
  fontSize: '15px',
};

const errorStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '24px',
  color: 'var(--color-red)',
  background: 'var(--color-red-light)',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border-red)',
  fontSize: '14px',
};

const prCardStyle: React.CSSProperties = {
  padding: '14px',
  background: 'var(--color-gray-50)',
  border: '1px solid var(--color-gray-100)',
  borderRadius: 'var(--radius-md)',
  minWidth: 0,
};

const prDistanceLabelStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--color-gray-500)',
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  marginBottom: '6px',
};

const prValueStyle: React.CSSProperties = {
  fontSize: '17px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const prDateStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--color-gray-500)',
  marginTop: '3px',
};

const prEmptyStyle: React.CSSProperties = {
  fontSize: '17px',
  fontWeight: 400,
  color: 'var(--color-gray-300)',
};

function getPRLabel(targetDistance: number): string {
  if (targetDistance === 5) return '5K';
  if (targetDistance === 10) return '10K';
  if (targetDistance === 21.1) return 'Half';
  if (targetDistance === 42.2) return 'Marathon';
  return `${targetDistance}K`;
}

const steps = [
  ['Pick a plan', '5K through marathon, or a custom schedule.'],
  ['Log each session', 'Distance, time, effort, and how your body felt.'],
  ['Review the change', 'Cadence proposes the next stage and explains why.'],
];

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
        const response = await api.get<RawDashboardData>('/dashboard');
        if (!cancelled) {
          setData(normalizeDashboardData(response.data));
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
    return <div style={loadingStyle}>Loading dashboard…</div>;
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

  const isFirstRun =
    data.recentActivity.length === 0 &&
    data.monthlyMileage.length === 0 &&
    data.personalRecords.length === 0;

  return (
    <div style={containerStyle}>
      <PageHeader
        eyebrow={format(new Date(), 'EEEE, d MMMM')}
        title="Dashboard"
        description="Your training at a glance — mileage, pace trend, and the runs behind them."
      />

      {isFirstRun ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '32px 32px 28px' }}>
            <Badge tone="primary">Getting started</Badge>
            <h2 style={{ fontSize: '24px', lineHeight: 1.2, fontWeight: 700, margin: '14px 0 8px' }}>
              Your first week starts with a plan
            </h2>
            <p style={{ fontSize: '14px', lineHeight: 1.6, color: 'var(--color-gray-600)', maxWidth: '58ch' }}>
              Cadence builds your week from a training plan, then adapts the next one from what you
              actually ran — mileage, pace, effort and how you felt.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '18px' }}>
              <Link to="/plans" style={primaryActionStyle}>Set up a plan</Link>
              <Link to="/log" style={secondaryActionStyle}>Log a workout</Link>
            </div>
          </div>
          <ol className="cadence-steps" style={{ listStyle: 'none' }}>
            {steps.map(([title, body], index) => (
              <li key={title} className="cadence-step">
                <span
                  className="cadence-num"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '24px',
                    height: '24px',
                    borderRadius: '999px',
                    background: 'var(--color-gray-100)',
                    color: 'var(--color-gray-600)',
                    fontSize: '12px',
                    fontWeight: 600,
                    marginBottom: '10px',
                  }}
                >
                  {index + 1}
                </span>
                <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '3px' }}>{title}</div>
                <p style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--color-gray-600)' }}>{body}</p>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <>
          <DashboardMetrics
            monthlyTotal={totalMonthlyMileage}
            currentStreak={data.currentStreak}
            weeklyTotal={data.weeklyTotal}
          />

          <div className="cadence-dashboard-grid">
            <div className="cadence-dashboard-col">
              <MileageChart
                data={data.monthlyMileage}
                onBarClick={handleBarClick}
                selectedMonth={selectedMonth}
              />
              <PaceTrendChart data={data.paceTrend} />
            </div>

            <div className="cadence-dashboard-col">
              <Card>
                <SectionHeading title="Personal records" />
                <div className="cadence-pr-grid">
                  {standardDistances.map((dist) => {
                    const pr = data.personalRecords.find((r) => r.targetDistance === dist);
                    return (
                      <div key={dist} style={prCardStyle}>
                        <div style={prDistanceLabelStyle}>{getPRLabel(dist)}</div>
                        {pr ? (
                          <>
                            <div className="cadence-num" style={prValueStyle}>{formatPace(pr.pace)}</div>
                            <div style={prDateStyle}>{formatPRDate(pr.date)}</div>
                          </>
                        ) : (
                          <>
                            <div style={prEmptyStyle}>—</div>
                            <div style={prDateStyle}>No result yet</div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>

              <RecentActivity activities={data.recentActivity.slice(0, 6)} />
            </div>
          </div>

          <MilestoneCelebrationStack />
        </>
      )}
    </div>
  );
}
