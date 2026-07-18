import { format } from 'date-fns';
import { Link } from 'react-router-dom';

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

const sectionStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  marginBottom: '16px',
};

const itemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  padding: '10px 0',
  borderBottom: '1px solid var(--color-gray-200)',
};

const itemLeftStyle: React.CSSProperties = {
  flex: 1,
};

const dateStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
  fontWeight: 500,
};

const distanceStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const itemRightStyle: React.CSSProperties = {
  textAlign: 'right' as const,
};

const durationStyle: React.CSSProperties = {
  fontSize: '14px',
  color: 'var(--color-gray-800)',
  fontWeight: 500,
};

const paceStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
};

const metaStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-600)',
  marginTop: '4px',
};

const notesStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
  fontStyle: 'italic',
  marginTop: '2px',
};

const emptyStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '32px',
  color: 'var(--color-gray-600)',
  fontSize: '14px',
};

export function RecentActivity({ activities }: RecentActivityProps) {
  if (activities.length === 0) {
    return (
      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>Recent Activity</div>
        <div style={emptyStyle}>
          No recent workouts yet.{' '}
          <Link to="/log" style={{ color: 'var(--color-primary)' }}>
            Log your first workout
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={sectionStyle}>
      <div style={sectionTitleStyle}>Recent Activity</div>
      {activities.map((activity) => (
        <div key={activity.id} style={itemStyle}>
          <div style={itemLeftStyle}>
            <div style={dateStyle}>
              {format(new Date(activity.date), 'MMM d')}
            </div>
            <div style={distanceStyle}>
              {Number(activity.distanceKm).toFixed(1)} km
            </div>
            {activity.routeName && (
              <div style={metaStyle}>{activity.routeName}</div>
            )}
            {activity.notes && (
              <div style={notesStyle}>{activity.notes}</div>
            )}
          </div>
          <div style={itemRightStyle}>
            <div style={durationStyle}>{activity.durationMinutes} min</div>
            <div style={paceStyle}>{activity.pace.toFixed(2)} min/km</div>
            {activity.perceivedEffort !== null && (
              <div style={metaStyle}>RPE: {activity.perceivedEffort}/10</div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
