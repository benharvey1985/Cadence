import { useEffect, useState, useCallback } from 'react';
import { api } from '../api/client';

interface UserInfo {
  id: string;
  name: string;
  email: string;
}

interface FriendItem {
  id: string;
  friend: UserInfo;
  since: string;
}

interface PendingRequest {
  id: string;
  requester: UserInfo;
  createdAt: string;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '24px',
};

const titleStyle: React.CSSProperties = {
  fontSize: '24px',
  fontWeight: 700,
  color: 'var(--color-gray-900)',
  margin: 0,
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

const cardStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
};

const cardTitleStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
  marginBottom: '12px',
};

const friendRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-gray-100)',
};

const friendInfoStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '2px',
};

const friendNameStyle: React.CSSProperties = {
  fontSize: '14px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const friendEmailStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-500)',
};

const acceptButtonStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-sm)',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 600,
  marginRight: '6px',
};

const rejectButtonStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: 'transparent',
  color: 'var(--color-gray-600)',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-sm)',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 500,
};

const removeButtonStyle: React.CSSProperties = {
  padding: '6px 14px',
  background: '#fef2f2',
  color: '#dc2626',
  border: '1px solid #fecaca',
  borderRadius: 'var(--radius-sm)',
  cursor: 'pointer',
  fontSize: '12px',
  fontWeight: 500,
};

const formStyle: React.CSSProperties = {
  display: 'flex',
  gap: '8px',
  marginTop: '12px',
};

const inputStyle: React.CSSProperties = {
  flex: 1,
  padding: '10px 12px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  color: 'var(--color-gray-900)',
  outline: 'none',
};

const sendButtonStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
  whiteSpace: 'nowrap',
};

const emptyStyle: React.CSSProperties = {
  fontSize: '14px',
  color: 'var(--color-gray-500)',
};

export default function Friends() {
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [friendIdInput, setFriendIdInput] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [friendsRes, pendingRes] = await Promise.all([
        api.get<FriendItem[]>('/friends'),
        api.get<PendingRequest[]>('/friends/pending'),
      ]);
      setFriends(friendsRes.data);
      setPendingRequests(pendingRes.data);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load friends';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleAccept = async (id: string) => {
    try {
      await api.put(`/friends/${id}/accept`, {});
      fetchData();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to accept request';
      alert(msg);
    }
  };

  const handleReject = async (id: string) => {
    try {
      await api.put(`/friends/${id}/reject`, {});
      fetchData();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to reject request';
      alert(msg);
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await api.delete(`/friends/${id}`);
      fetchData();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to remove friend';
      alert(msg);
    }
  };

  const handleSendRequest = async () => {
    if (!friendIdInput.trim()) return;
    try {
      await api.post('/friends/request', { addresseeId: friendIdInput.trim() });
      setFriendIdInput('');
      alert('Friend request sent!');
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to send friend request';
      alert(msg);
    }
  };

  if (loading) {
    return <div style={loadingStyle}>Loading friends...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  return (
    <div style={containerStyle}>
      <h1 style={titleStyle}>Friends</h1>

      {/* Pending Requests */}
      {pendingRequests.length > 0 && (
        <div style={cardStyle}>
          <div style={cardTitleStyle}>
            Pending Requests ({pendingRequests.length})
          </div>
          {pendingRequests.map((req) => (
            <div key={req.id} style={friendRowStyle}>
              <div style={friendInfoStyle}>
                <span style={friendNameStyle}>{req.requester.name}</span>
                <span style={friendEmailStyle}>{req.requester.email}</span>
              </div>
              <div>
                <button
                  style={acceptButtonStyle}
                  onClick={() => handleAccept(req.id)}
                >
                  Accept
                </button>
                <button
                  style={rejectButtonStyle}
                  onClick={() => handleReject(req.id)}
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Friend */}
      <div style={cardStyle}>
        <div style={cardTitleStyle}>Add Friend</div>
        <div style={formStyle}>
          <input
            style={inputStyle}
            placeholder="Enter user ID to send friend request"
            value={friendIdInput}
            onChange={(e) => setFriendIdInput(e.target.value)}
          />
          <button
            style={sendButtonStyle}
            onClick={handleSendRequest}
            disabled={!friendIdInput.trim()}
          >
            Send Request
          </button>
        </div>
      </div>

      {/* Friends List */}
      <div style={cardStyle}>
        <div style={cardTitleStyle}>
          My Friends ({friends.length})
        </div>
        {friends.length === 0 ? (
          <div style={emptyStyle}>
            No friends yet. Send a friend request to get started!
          </div>
        ) : (
          friends.map((f) => (
            <div key={f.id} style={friendRowStyle}>
              <div style={friendInfoStyle}>
                <span style={friendNameStyle}>{f.friend.name}</span>
                <span style={friendEmailStyle}>{f.friend.email}</span>
              </div>
              <button
                style={removeButtonStyle}
                onClick={() => handleRemove(f.id)}
              >
                Remove
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
