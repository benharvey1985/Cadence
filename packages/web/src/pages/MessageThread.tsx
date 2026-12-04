import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';

interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: 'calc(100vh - 140px)',
  gap: '16px',
};

const headerStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
};

const titleStyle: React.CSSProperties = {
  fontSize: '20px',
  fontWeight: 700,
  color: 'var(--color-gray-900)',
  margin: 0,
};

const backButtonStyle: React.CSSProperties = {
  padding: '6px 12px',
  background: 'transparent',
  color: 'var(--color-primary)',
  border: '1px solid var(--color-primary)',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '13px',
  fontWeight: 500,
};

const messagesContainerStyle: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
  padding: '16px',
  background: 'var(--color-gray-50)',
  borderRadius: 'var(--radius-md)',
};

const messageRowStyle = (isOwn: boolean): React.CSSProperties => ({
  display: 'flex',
  justifyContent: isOwn ? 'flex-end' : 'flex-start',
});

const messageBubbleStyle = (isOwn: boolean): React.CSSProperties => ({
  maxWidth: '70%',
  padding: '10px 14px',
  borderRadius: 'var(--radius-md)',
  background: isOwn ? 'var(--color-primary)' : 'var(--color-white)',
  color: isOwn ? 'var(--color-white)' : 'var(--color-gray-900)',
  fontSize: '14px',
  lineHeight: 1.4,
  boxShadow: 'var(--shadow-sm)',
});

const messageTimeStyle = (isOwn: boolean): React.CSSProperties => ({
  fontSize: '11px',
  color: isOwn ? 'rgba(255,255,255,0.7)' : 'var(--color-gray-400)',
  marginTop: '4px',
  textAlign: isOwn ? 'right' : 'left',
});

const inputContainerStyle: React.CSSProperties = {
  display: 'flex',
  gap: '8px',
  padding: '8px',
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
};

const inputStyle: React.CSSProperties = {
  flex: 1,
  padding: '10px 14px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  outline: 'none',
  color: 'var(--color-gray-900)',
};

const sendButtonStyle: React.CSSProperties = {
  padding: '8px 20px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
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

function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) {
    return `Today ${formatTime(dateStr)}`;
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return `Yesterday ${formatTime(dateStr)}`;
  }
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MessageThread() {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // StrictMode mounts effects twice; one PUT per message is enough.
  const markedReadRef = useRef<Set<string>>(new Set());

  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchMessages = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<Message[]>(`/messages/${userId}`);
      setMessages(response.data);
      setTimeout(scrollToBottom, 50);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load messages';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  // Opening a thread clears the unread badge: mark each inbound unread message
  // read but never block rendering (or the read receipt) on those calls.
  useEffect(() => {
    if (!user) return;
    for (const msg of messages) {
      if (msg.receiverId === user.id && msg.readAt === null && !markedReadRef.current.has(msg.id)) {
        markedReadRef.current.add(msg.id);
        api.put(`/messages/${msg.id}/read`, {}).catch(() => {});
      }
    }
  }, [messages, user]);

  const handleSend = async () => {
    if (!newMessage.trim() || !userId) return;
    setSending(true);
    try {
      await api.post('/messages', {
        receiverId: userId,
        body: newMessage.trim(),
      });
      setNewMessage('');
      fetchMessages();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to send message';
      alert(msg);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (loading) {
    return <div style={loadingStyle}>Loading messages...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <button style={backButtonStyle} onClick={() => navigate('/messages')}>
          ← Back
        </button>
        <h1 style={titleStyle}>Messages</h1>
      </div>

      <div style={messagesContainerStyle}>
        {messages.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              color: 'var(--color-gray-500)',
              padding: '40px',
            }}
          >
            No messages yet. Send one to start the conversation!
          </div>
        ) : (
          messages.map((msg) => {
            // For display: we show outgoing messages on the right and incoming on the left.
            // In a thread with another user, "own" messages are those WE sent.
            // Since the API returns messages where we are either sender or receiver,
            // we need to tell which is ours. The current user's ID is not stored in
            // the frontend context. So we interpret any message where senderId === userId
            // (the route param) as "theirs", and where receiverId === userId as "ours".
            // Actually this is wrong — looking at it again:
            // GET /messages/:userId returns messages between current user and :userId
            // So senderId could be current user's ID or the other user's ID.
            // Since we don't know our own user ID without auth context, we'll show
            // messages from senderId === routeParam on the left (the other person),
            // and the rest on the right (us).
            const isOtherPerson = msg.senderId === userId;
            return (
              <div key={msg.id} style={messageRowStyle(!isOtherPerson)}>
                <div>
                  <div style={messageBubbleStyle(!isOtherPerson)}>
                    {msg.body}
                  </div>
                  <div style={messageTimeStyle(!isOtherPerson)}>
                    {formatDate(msg.createdAt)}
                    {msg.readAt && !isOtherPerson && ' · Read'}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <div style={inputContainerStyle}>
        <input
          style={inputStyle}
          placeholder="Type a message..."
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          style={sendButtonStyle}
          onClick={handleSend}
          disabled={sending || !newMessage.trim()}
        >
          {sending ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  );
}
