import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import {
  Card,
  EmptyState,
  PageHeader,
  primaryActionStyle,
  secondaryActionStyle,
} from '../components/ui';

interface WorkoutInfo {
  id: string;
  date: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  perceivedEffort: number | null;
  notes: string | null;
}

interface UserInfo {
  id: string;
  name: string;
  email: string;
}

interface FeedEntry {
  id: string;
  userId: string;
  privacy: string;
  createdAt: string;
  workoutLogId: string | null;
  workout: WorkoutInfo | null;
  user: UserInfo;
}

interface Comment {
  id: string;
  workoutLogId: string;
  userId: string;
  body: string;
  createdAt: string;
  user: UserInfo;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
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
  cursor: 'pointer',
};

const entryStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
};

const entryHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const userNameStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const privacyBadgeStyle: React.CSSProperties = {
  fontSize: '11px',
  color: 'var(--color-gray-500)',
  background: 'var(--color-gray-100)',
  padding: '2px 8px',
  borderRadius: 'var(--radius-sm)',
};

const timeStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
};

const workoutCardStyle: React.CSSProperties = {
  background: 'var(--color-gray-50)',
  borderRadius: 'var(--radius-md)',
  padding: '14px',
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
};

const statRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: '16px',
};

const statStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-700)',
};

const statLabelStyle: React.CSSProperties = {
  color: 'var(--color-gray-400)',
};

const notesStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-600)',
  fontStyle: 'italic',
  lineHeight: 1.4,
};

const commentSectionStyle: React.CSSProperties = {
  borderTop: '1px solid var(--color-gray-100)',
  paddingTop: '12px',
  marginTop: '4px',
};

const commentItemStyle: React.CSSProperties = {
  display: 'flex',
  gap: '8px',
  padding: '6px 0',
  fontSize: '13px',
};

const commentAuthorStyle: React.CSSProperties = {
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  whiteSpace: 'nowrap',
};

const commentBodyStyle: React.CSSProperties = {
  color: 'var(--color-gray-700)',
  lineHeight: 1.4,
};

const commentFormStyle: React.CSSProperties = {
  display: 'flex',
  gap: '8px',
  marginTop: '8px',
};

const commentInputStyle: React.CSSProperties = {
  flex: 1,
  padding: '8px 12px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '13px',
  outline: 'none',
};

const postButtonStyle: React.CSSProperties = {
  padding: '8px 14px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 600,
  whiteSpace: 'nowrap',
};

const loadMoreStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '20px',
  color: 'var(--color-primary)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 500,
};

function formatTimeAgo(dateStr: string): string {
  const now = Date.now();
  const date = new Date(dateStr).getTime();
  const diffMinutes = Math.floor((now - date) / 60000);
  if (diffMinutes < 1) return 'just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  return `${h}h ${m}min`;
}

export default function Feed() {
  const [entries, setEntries] = useState<FeedEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  const fetchFeed = useCallback(async (cursor?: string) => {
    if (!cursor) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }
    setError(null);
    try {
      const path = cursor ? `/feed?cursor=${encodeURIComponent(cursor)}` : '/feed';
      const response = await api.get<FeedEntry[]>(path);
      if (cursor) {
        setEntries((prev) => [...prev, ...response.data]);
      } else {
        setEntries(response.data);
      }
      setNextCursor((response.meta?.nextCursor as string) ?? null);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load feed';
      setError(msg);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  const loadMore = useCallback(() => {
    if (nextCursor && !loadingMore) {
      fetchFeed(nextCursor);
    }
  }, [nextCursor, loadingMore, fetchFeed]);

  const fetchComments = useCallback(async (workoutLogId: string) => {
    try {
      const response = await api.get<Comment[]>(`/workouts/${workoutLogId}/comments`);
      setComments((prev) => ({ ...prev, [workoutLogId]: response.data }));
    } catch {
      // Silently fail — comments may not load for some entries
    }
  }, []);

  const handleToggleComments = useCallback((workoutLogId: string) => {
    const isExpanded = expandedComments[workoutLogId];
    if (!isExpanded && !comments[workoutLogId]) {
      fetchComments(workoutLogId);
    }
    setExpandedComments((prev) => ({ ...prev, [workoutLogId]: !isExpanded }));
  }, [expandedComments, comments, fetchComments]);

  const handlePostComment = useCallback(async (workoutLogId: string) => {
    const body = commentInputs[workoutLogId]?.trim();
    if (!body) return;
    try {
      await api.post(`/workouts/${workoutLogId}/comments`, { body });
      setCommentInputs((prev) => ({ ...prev, [workoutLogId]: '' }));
      fetchComments(workoutLogId);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to post comment';
      alert(msg);
    }
  }, [commentInputs, fetchComments]);

  if (loading) {
    return <div style={loadingStyle}>Loading feed...</div>;
  }

  if (error && entries.length === 0) {
    return <div style={errorStyle}>{error}</div>;
  }

  return (
    <div style={containerStyle}>
      <PageHeader
        title="Activity Feed"
        description="Workouts from the runners you follow and the clubs you belong to."
      />

      {entries.length === 0 && !loading ? (
        <Card>
          <EmptyState
            title="Nothing in your feed yet"
            description="The feed fills up as friends and club members log their runs. Add a runner or join a club to get started."
          >
            <Link to="/friends" style={primaryActionStyle}>Find friends</Link>
            <Link to="/clubs" style={secondaryActionStyle}>Browse clubs</Link>
          </EmptyState>
        </Card>
      ) : (
        <>
          {entries.map((entry) => (
            <div key={entry.id} style={entryStyle}>
              <div style={entryHeaderStyle}>
                <span style={userNameStyle}>{entry.user?.name ?? 'Unknown'}</span>
                <div>
                  <span style={privacyBadgeStyle}>{entry.privacy}</span>
                  <span style={{ ...timeStyle, marginLeft: '8px' }}>
                    {formatTimeAgo(entry.createdAt)}
                  </span>
                </div>
              </div>

              {entry.workout && (
                <div style={workoutCardStyle}>
                  <div style={statRowStyle}>
                    <span style={statStyle}>
                      <span style={statLabelStyle}>Distance: </span>
                      {Number(entry.workout.distanceKm).toFixed(2)} km
                    </span>
                    <span style={statStyle}>
                      <span style={statLabelStyle}>Duration: </span>
                      {formatDuration(entry.workout.durationMinutes ?? 0)}
                    </span>
                    {entry.workout.perceivedEffort && (
                      <span style={statStyle}>
                        <span style={statLabelStyle}>Effort: </span>
                        {entry.workout.perceivedEffort}/10
                      </span>
                    )}
                  </div>
                  {entry.workout.notes && (
                    <div style={notesStyle}>"{entry.workout.notes}"</div>
                  )}
                </div>
              )}

              {/* Comment section */}
              {entry.workoutLogId && (
                <div style={commentSectionStyle}>
                  <div
                    style={{
                      fontSize: '13px',
                      color: 'var(--color-primary)',
                      cursor: 'pointer',
                      fontWeight: 500,
                    }}
                    onClick={() => handleToggleComments(entry.workoutLogId!)}
                  >
                    {expandedComments[entry.workoutLogId]
                      ? 'Hide comments'
                      : `Comments (${comments[entry.workoutLogId]?.length ?? 0})`}
                  </div>

                  {expandedComments[entry.workoutLogId] && (
                    <>
                      {comments[entry.workoutLogId]?.map((c) => (
                        <div key={c.id} style={commentItemStyle}>
                          <span style={commentAuthorStyle}>
                            {c.user.name}:
                          </span>
                          <span style={commentBodyStyle}>{c.body}</span>
                        </div>
                      ))}

                      <div style={commentFormStyle}>
                        <input
                          style={commentInputStyle}
                          placeholder="Write a comment..."
                          value={commentInputs[entry.workoutLogId] ?? ''}
                          onChange={(e) =>
                            setCommentInputs((prev) => ({
                              ...prev,
                              [entry.workoutLogId!]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handlePostComment(entry.workoutLogId!);
                            }
                          }}
                        />
                        <button
                          style={postButtonStyle}
                          onClick={() => handlePostComment(entry.workoutLogId!)}
                          disabled={
                            !(commentInputs[entry.workoutLogId]?.trim())
                          }
                        >
                          Post
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}

          {nextCursor && (
            <div style={loadMoreStyle} onClick={loadMore}>
              {loadingMore ? 'Loading...' : 'Load more'}
            </div>
          )}
        </>
      )}
    </div>
  );
}
