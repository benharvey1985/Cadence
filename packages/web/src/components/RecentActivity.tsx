import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { Card, EmptyState, SectionHeading, ghostActionStyle, primaryActionStyle } from './ui';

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

interface RecentActivityProps {
  activities: RecentActivityItem[];
}

function formatPace(pace: number): string {
  const minutes = Math.floor(pace);
  const seconds = Math.round((pace - minutes) * 60);
  return `${minutes}:${String(seconds).padStart(2, '0')} /km`;
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: '12px',
  padding: '12px 0',
  borderTop: '1px solid var(--color-gray-100)',
};

const dateChipStyle: React.CSSProperties = {
  flexShrink: 0,
  width: '46px',
  paddingTop: '2px',
  textAlign: 'center',
};

const dateDayStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '11px',
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--color-gray-500)',
};

const dateNumberStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '20px',
  lineHeight: 1.1,
  fontWeight: 600,
  color: 'var(--color-gray-800)',
};

export function RecentActivity({ activities }: RecentActivityProps) {
  if (activities.length === 0) {
    return (
      <Card>
        <SectionHeading title="Recent activity" />
        <EmptyState
          title="Nothing logged yet"
          description="Every run you log shows up here with its distance, duration and effort."
        >
          <Link to="/log" style={primaryActionStyle}>Log a workout</Link>
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card>
      <SectionHeading
        title="Recent activity"
        action={
          <Link to="/log" style={ghostActionStyle}>
            Log a run
          </Link>
        }
      />
      {activities.map((activity, index) => {
        const date = new Date(activity.date);
        return (
          <div
            key={activity.id}
            style={{ ...rowStyle, ...(index === 0 ? { borderTop: 0, paddingTop: 0 } : null) }}
          >
            <div style={dateChipStyle} aria-hidden="true">
              <span style={dateDayStyle}>{format(date, 'MMM')}</span>
              <span style={dateNumberStyle}>{format(date, 'd')}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px' }}>
                <span className="cadence-num" style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-gray-900)' }}>
                  {Number(activity.distanceKm).toFixed(1)} km
                </span>
                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-gray-700)', whiteSpace: 'nowrap' }}>
                  {activity.durationMinutes} min
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', marginTop: '2px' }}>
                <span style={{ fontSize: '12px', color: 'var(--color-gray-500)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {activity.routeName ?? 'Run'}
                  {activity.notes ? ` · ${activity.notes}` : ''}
                </span>
                <span className="cadence-num" style={{ fontSize: '11px', color: 'var(--color-gray-500)', whiteSpace: 'nowrap' }}>
                  {formatPace(activity.pace)}
                </span>
              </div>
              {activity.perceivedEffort !== null && (
                <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span
                    style={{
                      height: '4px',
                      width: `${Math.max(6, activity.perceivedEffort * 6)}px`,
                      maxWidth: '60px',
                      borderRadius: '999px',
                      background: activity.perceivedEffort >= 8 ? '#b45309' : '#93c5fd',
                    }}
                  />
                  <span style={{ fontSize: '11px', color: 'var(--color-gray-500)' }}>
                    RPE {activity.perceivedEffort}/10
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
