import { useEffect, useState, useCallback } from 'react';
import { api } from '../../api/client';

interface User {
  id: string;
  email: string;
  name: string | null;
  isAdmin: boolean;
  isActive: boolean;
  createdAt: string;
}

interface UserListResponse {
  data: User[];
  meta: { total: number; page: number; limit: number };
}

const containerStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
  overflow: 'hidden',
};

const headerStyle: React.CSSProperties = {
  padding: '16px 20px',
  borderBottom: '1px solid var(--color-gray-200)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const titleStyle: React.CSSProperties = {
  fontSize: '18px',
  fontWeight: 600,
  color: 'var(--color-gray-900)',
};

const searchInputStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-gray-300)',
  borderRadius: 'var(--radius-md)',
  fontSize: '14px',
  width: '240px',
};

const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 20px',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--color-gray-400)',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  borderBottom: '1px solid var(--color-gray-200)',
  background: 'var(--color-gray-50)',
};

const tdStyle: React.CSSProperties = {
  padding: '12px 20px',
  fontSize: '14px',
  color: 'var(--color-gray-700)',
  borderBottom: '1px solid var(--color-gray-100)',
};

const badgeBase: React.CSSProperties = {
  display: 'inline-block',
  padding: '2px 8px',
  borderRadius: '12px',
  fontSize: '12px',
  fontWeight: 500,
};

const activeBadge: React.CSSProperties = {
  ...badgeBase,
  background: '#dcfce7',
  color: '#166534',
};

const disabledBadge: React.CSSProperties = {
  ...badgeBase,
  background: '#fef2f2',
  color: '#991b1b',
};

const adminBadge: React.CSSProperties = {
  ...badgeBase,
  background: '#e0e7ff',
  color: '#4338ca',
  marginLeft: '6px',
};

const btnBase: React.CSSProperties = {
  padding: '6px 12px',
  border: 'none',
  borderRadius: 'var(--radius-md)',
  fontSize: '13px',
  fontWeight: 500,
  cursor: 'pointer',
};

const disableBtn: React.CSSProperties = {
  ...btnBase,
  background: '#fef3c7',
  color: '#92400e',
};

const enableBtn: React.CSSProperties = {
  ...btnBase,
  background: '#dcfce7',
  color: '#166534',
};

const deleteBtn: React.CSSProperties = {
  ...btnBase,
  background: '#fef2f2',
  color: '#991b1b',
  marginLeft: '8px',
};

const emptyStyle: React.CSSProperties = {
  textAlign: 'center',
  padding: '40px',
  color: 'var(--color-gray-400)',
  fontSize: '14px',
};

// Confirmation dialog styles
const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.4)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
};

const dialogStyle: React.CSSProperties = {
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  padding: '24px',
  maxWidth: '400px',
  width: '90%',
  boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
};

const dialogTitleStyle: React.CSSProperties = {
  fontSize: '16px',
  fontWeight: 600,
  marginBottom: '8px',
};

const dialogBodyStyle: React.CSSProperties = {
  fontSize: '14px',
  color: 'var(--color-gray-600)',
  marginBottom: '20px',
  lineHeight: 1.5,
};

const dialogActionsStyle: React.CSSProperties = {
  display: 'flex',
  gap: '8px',
  justifyContent: 'flex-end',
};

const cancelBtn: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-gray-100)',
  color: 'var(--color-gray-700)',
};

const confirmDeleteBtn: React.CSSProperties = {
  ...btnBase,
  background: '#dc2626',
  color: '#fff',
};

const confirmToggleBtn: React.CSSProperties = {
  ...btnBase,
  background: 'var(--color-primary)',
  color: '#fff',
};

type ConfirmAction =
  | { type: 'toggle'; user: User }
  | { type: 'delete'; user: User }
  | null;

export default function AdminUsers() {
  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const limit = 20;

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (search) params.set('search', search);
      const response = await api.get<UserListResponse>(`/admin/users?${params}`);
      setUsers(response.data);
      setTotal(response.meta.total);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to load users';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggle = async (user: User) => {
    try {
      await api.put(`/admin/users/${user.id}/toggle-active`, {});
      setConfirm(null);
      fetchUsers();
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to toggle user';
      setError(msg);
      setConfirm(null);
    }
  };

  const handleDelete = async (userId: string) => {
    try {
      await api.delete(`/admin/users/${userId}`);
      setConfirm(null);
      fetchUsers();
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'message' in err
        ? (err as { message: string }).message
        : 'Failed to delete user';
      setError(msg);
      setConfirm(null);
    }
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <div>
      <div style={containerStyle}>
        <div style={headerStyle}>
          <div style={titleStyle}>Users ({total})</div>
          <input
            type="text"
            placeholder="Search by email or name..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            style={searchInputStyle}
          />
        </div>

        {error && (
          <div style={{ padding: '12px 20px', background: '#fef2f2', color: '#991b1b', fontSize: '14px' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={emptyStyle}>Loading users...</div>
        ) : users.length === 0 ? (
          <div style={emptyStyle}>No users found</div>
        ) : (
          <>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Email</th>
                  <th style={thStyle}>Name</th>
                  <th style={thStyle}>Role</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Joined</th>
                  <th style={thStyle}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td style={tdStyle}>{user.email}</td>
                    <td style={tdStyle}>{user.name ?? '—'}</td>
                    <td style={tdStyle}>
                      <span style={badgeBase}>user</span>
                      {user.isAdmin && <span style={adminBadge}>admin</span>}
                    </td>
                    <td style={tdStyle}>
                      <span style={user.isActive ? activeBadge : disabledBadge}>
                        {user.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td style={tdStyle}>
                      <button
                        style={user.isActive ? disableBtn : enableBtn}
                        onClick={() => setConfirm({ type: 'toggle', user })}
                      >
                        {user.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        style={deleteBtn}
                        onClick={() => setConfirm({ type: 'delete', user })}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {totalPages > 1 && (
              <div style={{
                display: 'flex',
                justifyContent: 'center',
                gap: '8px',
                padding: '16px',
              }}>
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{ ...btnBase, opacity: page <= 1 ? 0.5 : 1 }}
                >
                  Previous
                </button>
                <span style={{ padding: '6px 12px', fontSize: '14px', color: 'var(--color-gray-600)' }}>
                  Page {page} of {totalPages}
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  style={{ ...btnBase, opacity: page >= totalPages ? 0.5 : 1 }}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirmation Dialog */}
      {confirm && (
        <div style={overlayStyle} onClick={() => setConfirm(null)}>
          <div style={dialogStyle} onClick={(e) => e.stopPropagation()}>
            {confirm.type === 'delete' ? (
              <>
                <div style={dialogTitleStyle}>Delete User</div>
                <div style={dialogBodyStyle}>
                  Are you sure you want to delete <strong>{confirm.user.email}</strong>?
                  This action cannot be undone.
                </div>
                <div style={dialogActionsStyle}>
                  <button style={cancelBtn} onClick={() => setConfirm(null)}>Cancel</button>
                  <button style={confirmDeleteBtn} onClick={() => handleDelete(confirm.user.id)}>
                    Delete
                  </button>
                </div>
              </>
            ) : (
              <>
                <div style={dialogTitleStyle}>
                  {confirm.user.isActive ? 'Disable' : 'Enable'} User
                </div>
                <div style={dialogBodyStyle}>
                  Are you sure you want to {confirm.user.isActive ? 'disable' : 'enable'} <strong>{confirm.user.email}</strong>?
                </div>
                <div style={dialogActionsStyle}>
                  <button style={cancelBtn} onClick={() => setConfirm(null)}>Cancel</button>
                  <button style={confirmToggleBtn} onClick={() => handleToggle(confirm.user)}>
                    {confirm.user.isActive ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
