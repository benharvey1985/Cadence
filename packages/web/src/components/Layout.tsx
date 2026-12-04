import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const navStyle: Record<string, React.CSSProperties> = {
  nav: {
    display: 'flex',
    alignItems: 'center',
    gap: '20px',
    padding: '12px 24px',
    background: 'var(--color-white)',
    borderBottom: '1px solid var(--color-gray-200)',
    boxShadow: 'var(--shadow-sm)',
    flexWrap: 'wrap',
  },
  logo: {
    fontWeight: 700,
    fontSize: '18px',
    color: 'var(--color-primary)',
    textDecoration: 'none',
    marginRight: '4px',
  },
  link: {
    color: 'var(--color-gray-600)',
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: 500,
    padding: '4px 0',
  },
  linkActive: {
    color: 'var(--color-primary)',
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: 600,
    padding: '4px 0',
    borderBottom: '2px solid var(--color-primary)',
  },
  adminLink: {
    color: '#dc2626',
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: 500,
    padding: '4px 0',
  },
  adminLinkActive: {
    color: '#dc2626',
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: 600,
    padding: '4px 0',
    borderBottom: '2px solid #dc2626',
  },
  logButton: {
    marginLeft: 'auto',
    padding: '8px 16px',
    background: 'var(--color-primary)',
    color: 'var(--color-white)',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
    textDecoration: 'none',
  },
  logoutButton: {
    padding: '8px 16px',
    background: 'transparent',
    color: 'var(--color-gray-500)',
    border: '1px solid var(--color-gray-300)',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: 500,
  },
};

export default function Layout() {
  const location = useLocation();
  const { user, logout } = useAuth();

  const isActive = (path: string) => {
    if (path === '/dashboard') return location.pathname === '/dashboard';
    return location.pathname.startsWith(path);
  };

  const linkStyle = (path: string) =>
    isActive(path) ? navStyle.linkActive : navStyle.link;

  const adminLinkStyle = isActive('/admin') ? navStyle.adminLinkActive : navStyle.adminLink;

  return (
    <div>
      <nav style={navStyle.nav}>
        <Link to="/dashboard" style={navStyle.logo}>
          Cadence
        </Link>
        <Link to="/dashboard" style={linkStyle('/dashboard')}>
          Dashboard
        </Link>
        <Link to="/plans" style={linkStyle('/plans')}>
          Plan
        </Link>
        <Link to="/week" style={linkStyle('/week')}>
          Week
        </Link>
        <Link to="/feed" style={linkStyle('/feed')}>
          Feed
        </Link>
        <Link to="/clubs" style={linkStyle('/clubs')}>
          Clubs
        </Link>
        <Link to="/friends" style={linkStyle('/friends')}>
          Friends
        </Link>
        <Link to="/messages" style={linkStyle('/messages')}>
          Messages
        </Link>
        {user?.isAdmin && (
          <Link to="/admin" style={adminLinkStyle}>
            Admin
          </Link>
        )}
        <Link to="/log" style={navStyle.logButton}>
          Log Workout
        </Link>
        {user && (
          <button onClick={logout} style={navStyle.logoutButton}>
            Sign out
          </button>
        )}
      </nav>
      <main style={{ padding: '24px', maxWidth: '960px', margin: '0 auto' }}>
        <Outlet />
      </main>
    </div>
  );
}
