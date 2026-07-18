import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

interface UserInfo {
  id: string;
  name: string;
  email: string;
}

interface Conversation {
  partner: UserInfo;
  lastMessageAt: string;
  lastMessageBody: string;
  unreadCount: number;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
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

const conversationListStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  overflow: 'hidden',
};

const convItemStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  padding: '16px 20px',
  cursor: 'pointer',
  borderBottom: '1px solid var(--color-gray-100)',
  transition: 'background 0.15s',
};

const convHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const convNameStyle: React.CSSProperties = {
  fontSize: '15px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const convTimeStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
};

const convPreviewStyle: React.CSSProperties = {
  fontSize: '13px',
  color: 'var(--color-gray-600)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  maxWidth: '100%',
};

const unreadBadgeStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  fontSize: '11px',
  fontWeight: 700,
  borderRadius: '10px',
  padding: '2px 8px',
  minWidth: '20px',
};

const emptyStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '48px',
  color: 'var(--color-gray-500)',
  fontSize: '14px',
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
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

export default function Messages() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchConversations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<Conversation[]>('/messages/conversations');
      setConversations(response.data);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load conversations';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  if (loading) {
    return <div style={loadingStyle}>Loading messages...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  return (
    <div style={containerStyle}>
      <h1 style={titleStyle}>Messages</h1>

      {conversations.length === 0 ? (
        <div style={emptyStyle}>
          No conversations yet. Go to the Friends page to start chatting!
        </div>
      ) : (
        <div style={conversationListStyle}>
          {conversations.map((conv) => (
            <div
              key={conv.partner.id}
              style={convItemStyle}
              onClick={() => navigate(`/messages/${conv.partner.id}`)}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.background =
                  'var(--color-gray-50)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.background = 'transparent';
              }}
            >
              <div style={convHeaderStyle}>
                <span style={convNameStyle}>{conv.partner.name}</span>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {conv.unreadCount > 0 && (
                    <span style={unreadBadgeStyle}>{conv.unreadCount}</span>
                  )}
                  <span style={convTimeStyle}>
                    {formatTimeAgo(conv.lastMessageAt)}
                  </span>
                </div>
              </div>
              <div style={convPreviewStyle}>{conv.lastMessageBody}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
