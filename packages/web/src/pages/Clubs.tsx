import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';

interface Club {
  id: string;
  name: string;
  description: string | null;
  createdBy: string;
  isPublic: boolean;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

interface NewClubForm {
  name: string;
  description: string;
  isPublic: boolean;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '24px',
};

const headerStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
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

const gridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: '16px',
};

const cardStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
  textDecoration: 'none',
  color: 'inherit',
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
  cursor: 'pointer',
};

const cardNameStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-primary)',
};

const cardDescStyle: React.CSSProperties = {
  fontSize: '14px',
  color: 'var(--color-gray-600)',
  lineHeight: 1.4,
};

const cardMetaStyle: React.CSSProperties = {
  fontSize: '12px',
  color: 'var(--color-gray-400)',
  display: 'flex',
  gap: '12px',
};

const createButtonStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
};

const formCardStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  padding: '20px',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
};

const formTitleStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const inputStyle: React.CSSProperties = {
  padding: '10px 12px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  color: 'var(--color-gray-900)',
  outline: 'none',
};

const textareaStyle: React.CSSProperties = {
  ...inputStyle,
  resize: 'vertical',
  minHeight: '60px',
};

const formRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
};

const labelStyle: React.CSSProperties = {
  fontSize: '14px',
  color: 'var(--color-gray-700)',
};

const submitButtonStyle: React.CSSProperties = {
  padding: '8px 16px',
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: 600,
  alignSelf: 'flex-start',
};

export default function Clubs() {
  const navigate = useNavigate();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newClub, setNewClub] = useState<NewClubForm>({
    name: '',
    description: '',
    isPublic: true,
  });

  const fetchClubs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<Club[]>('/clubs');
      setClubs(response.data);
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to load clubs';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClubs();
  }, [fetchClubs]);

  const handleCreate = async () => {
    if (!newClub.name.trim()) return;
    setCreating(true);
    try {
      await api.post('/clubs', {
        name: newClub.name.trim(),
        description: newClub.description.trim() || undefined,
        isPublic: newClub.isPublic,
      });
      setShowForm(false);
      setNewClub({ name: '', description: '', isPublic: true });
      fetchClubs();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? (err as { message: string }).message
          : 'Failed to create club';
      alert(msg);
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return <div style={loadingStyle}>Loading clubs...</div>;
  }

  if (error) {
    return <div style={errorStyle}>{error}</div>;
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <h1 style={titleStyle}>Clubs</h1>
        <button
          style={createButtonStyle}
          onClick={() => setShowForm(!showForm)}
        >
          {showForm ? 'Cancel' : 'Create Club'}
        </button>
      </div>

      {showForm && (
        <div style={formCardStyle}>
          <div style={formTitleStyle}>New Club</div>
          <input
            style={inputStyle}
            placeholder="Club name"
            value={newClub.name}
            onChange={(e) => setNewClub({ ...newClub, name: e.target.value })}
          />
          <textarea
            style={textareaStyle}
            placeholder="Description (optional)"
            value={newClub.description}
            onChange={(e) =>
              setNewClub({ ...newClub, description: e.target.value })
            }
          />
          <div style={formRowStyle}>
            <input
              type="checkbox"
              id="isPublic"
              checked={newClub.isPublic}
              onChange={(e) =>
                setNewClub({ ...newClub, isPublic: e.target.checked })
              }
            />
            <label htmlFor="isPublic" style={labelStyle}>
              Public club
            </label>
          </div>
          <button
            style={submitButtonStyle}
            onClick={handleCreate}
            disabled={creating || !newClub.name.trim()}
          >
            {creating ? 'Creating...' : 'Create Club'}
          </button>
        </div>
      )}

      <div style={gridStyle}>
        {clubs.map((club) => (
          <Link
            key={club.id}
            to={`/clubs/${club.id}`}
            style={cardStyle}
            onClick={() => navigate(`/clubs/${club.id}`)}
          >
            <div style={cardNameStyle}>{club.name}</div>
            {club.description && (
              <div style={cardDescStyle}>{club.description}</div>
            )}
            <div style={cardMetaStyle}>
              <span>{club.memberCount} member{club.memberCount !== 1 ? 's' : ''}</span>
              <span>{club.isPublic ? 'Public' : 'Private'}</span>
            </div>
          </Link>
        ))}
        {clubs.length === 0 && (
          <div style={{ color: 'var(--color-gray-500)', fontSize: '14px' }}>
            No clubs found. Create one to get started!
          </div>
        )}
      </div>
    </div>
  );
}
