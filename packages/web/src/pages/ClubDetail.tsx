import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';

interface User {
  id: string;
  name: string;
}

interface ClubMember {
  id: string;
  clubId: string;
  userId: string;
  role: string;
  user: User;
}

interface ClubDetail {
  id: string;
  name: string;
  description: string | null;
  createdBy: string;
  isPublic: boolean;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  creator: User;
  members: ClubMember[];
}

interface LeaderboardEntry {
  userId: string;
  totalDistance: string;
  runCount: number;
  userName: string;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '24px',
};

const headerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
};

const titleStyle: React.CSSProperties = {
  fontSize: '24px',
  fontWeight: 700,
  color: 'var(--color-gray-900)',
  margin: 0,
};

const metaStyle: React.CSSProperties = {
  fontSize: '14px',
  color: 'var(--color-gray-500)',
  marginTop: '4px',
};

const descriptionStyle: React.CSSProperties = {
  fontSize: '15px',
  color: 'var(--color-gray-700)',
  lineHeight: 1.5,
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
};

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
  marginBottom: '12px',
};

const loadingStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '48px',
  color: 'var(--color-gray-600)',
};

const errorStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '24px',
  color: '#dc2626',
  background: '#fef2f2',
  borderRadius: 'var(--radius-md)',
};

const memberListStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
};

const memberRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-gray-100)',
};

const memberNameStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 500,
  color: 'var(--color-gray-900)',
};

const memberRoleStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-500)',
  background: 'var(--color-gray-100)',
  padding: '2px 8px',
  borderRadius: 'var(--radius-sm)',
};

const leaderboardTableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '8px 12px',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--color-gray-500)',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  borderBottom: '2px solid var(--color-gray-200)',
};

const tdStyle: React.CSSProperties = {
  padding: '10px 12px',
  fontSize: '14px',
  color: 'var(--color-gray-900)',
  borderBottom: '1px solid var(--color-gray-100)',
};

const rankStyle: React.CSSProperties = {
  fontWeight: 700,
  color: 'var(--color-primary)',
  width: '32px',
};

const actionButtonStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
};

const backButtonStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: 'transparent',
  color: 'var(--color-primary)',
  border: '1px solid var(--color-primary)',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 500,
};

export default function ClubDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [club, setClub] = useState<ClubDetail | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const fetchData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [clubResponse, lbResponse] = await Promise.all([
        api.get<ClubDetail>(`/clubs/${id}`),
        api.get<LeaderboardEntry[]>(`/clubs/${id}/leaderboard`),
      ]);
      setClub(clubResponse.data);
      setLeaderboard(lbResponse.data);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load club details';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleJoin = async () => {
    if (!id) return;
    setJoining(true);
    try {
      await api.post(`/clubs/${id}/members`, {});
      fetchData();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to join club';
      alert(msg);
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async () => {
    if (!id || !user) return;
    setLeaving(true);
    try {
      await api.delete(`/clubs/${id}/members/${user.id}`);
      navigate('/clubs');
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to leave club';
      alert(msg);
    } finally {
      setLeaving(false);
    }
  };

  if (loading) {
    return <div style={loadingStyle}>Loading club...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  if (!club) return null;

  // Join only when the club is public and we are not already in it; members get Leave.
  const isMember = !!user && club.members.some((m) => m.userId === user.id);
  const showJoinButton = club.isPublic && !isMember;

  return (
    <div style={containerStyle}>
      <div>
        <button style={backButtonStyle} onClick={() => navigate('/clubs')}>
          ← Back to Clubs
        </button>
      </div>

      <div style={headerStyle}>
        <div>
          <h1 style={titleStyle}>{club.name}</h1>
          <div style={metaStyle}>
            Created by {club.creator.name} · {club.memberCount} member
            {club.memberCount !== 1 ? 's' : ''} ·{' '}
            {club.isPublic ? 'Public' : 'Private'}
          </div>
        </div>
        {showJoinButton && (
          <button
            style={actionButtonStyle}
            onClick={handleJoin}
            disabled={joining}
          >
            {joining ? 'Joining...' : 'Join Club'}
          </button>
        )}
        {isMember && (
          <button
            style={actionButtonStyle}
            onClick={handleLeave}
            disabled={leaving}
          >
            {leaving ? 'Leaving...' : 'Leave Club'}
          </button>
        )}
      </div>

      {club.description && (
        <div style={descriptionStyle}>{club.description}</div>
      )}

      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>Members ({club.members.length})</div>
        <div style={memberListStyle}>
          {club.members.map((m) => (
            <div key={m.id} style={memberRowStyle}>
              <span style={memberNameStyle}>{m.user.name}</span>
              {m.role === 'admin' && <span style={memberRoleStyle}>Admin</span>}
            </div>
          ))}
        </div>
      </div>

      <div style={sectionStyle}>
        <div style={sectionTitleStyle}>Monthly Leaderboard</div>
        {leaderboard.length === 0 ? (
          <div style={{ fontSize: '14px', color: 'var(--color-gray-500)' }}>
            No workouts logged this month yet.
          </div>
        ) : (
          <table style={leaderboardTableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>#</th>
                <th style={thStyle}>Runner</th>
                <th style={thStyle}>Distance</th>
                <th style={thStyle}>Runs</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((entry, index) => (
                <tr key={entry.userId}>
                  <td style={{ ...tdStyle, ...rankStyle }}>{index + 1}</td>
                  <td style={tdStyle}>{entry.userName}</td>
                  <td style={tdStyle}>
                    {Number(entry.totalDistance).toFixed(1)} km
                  </td>
                  <td style={tdStyle}>{entry.runCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
