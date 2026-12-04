import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { BrandGlyph, primaryActionStyle } from './ui';

const links = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/plans', label: 'Plan' },
  { to: '/week', label: 'Week' },
  { to: '/feed', label: 'Feed' },
  { to: '/clubs', label: 'Clubs' },
  { to: '/friends', label: 'Friends' },
  { to: '/messages', label: 'Messages' },
];

export default function Layout() {
  const location = useLocation();
  const { user, logout } = useAuth();

  const isActive = (path: string) => {
    if (path === '/dashboard') return location.pathname === '/dashboard';
    return location.pathname.startsWith(path);
  };

  return (
    <div>
      <a
        href="#main-content"
        style={{
          position: 'absolute',
          left: '-9999px',
          top: 0,
          padding: '10px 16px',
          background: 'var(--color-white)',
          borderRadius: 'var(--radius-md)',
          zIndex: 100,
        }}
      >
        Skip to content
      </a>

      <nav className="cadence-nav" aria-label="Main">
        <div className="cadence-shell">
          <div className="cadence-nav-inner">
            <Link to="/dashboard" className="cadence-brand">
              <span className="cadence-brand-mark">
                <BrandGlyph size={18} />
              </span>
              Cadence
            </Link>

            <div className="cadence-nav-links">
              {links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`cadence-nav-link${isActive(link.to) ? ' is-active' : ''}`}
                  aria-current={isActive(link.to) ? 'page' : undefined}
                >
                  {link.label}
                </Link>
              ))}
              {user?.isAdmin && (
                <Link
                  to="/admin"
                  className={`cadence-nav-link is-admin${isActive('/admin') ? ' is-active' : ''}`}
                  aria-current={isActive('/admin') ? 'page' : undefined}
                >
                  Admin
                </Link>
              )}
            </div>

            <div className="cadence-nav-actions">
              <Link to="/log" style={{ ...primaryActionStyle, whiteSpace: 'nowrap' }}>
                Log workout
              </Link>
              {user && (
                <button type="button" onClick={logout} className="cadence-signout">
                  Sign out
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      <main id="main-content" className="cadence-shell cadence-main">
        <Outlet />
      </main>
    </div>
  );
}
