import { Link, useLocation } from 'react-router-dom';

const sidebarStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  minWidth: '200px',
  padding: '16px',
  background: 'var(--color-white)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-sm)',
};

const linkStyle: React.CSSProperties = {
  display: 'block',
  padding: '8px 12px',
  color: 'var(--color-gray-600)',
  textDecoration: 'none',
  fontSize: '14px',
  fontWeight: 500,
  borderRadius: 'var(--radius-md)',
};

const linkActiveStyle: React.CSSProperties = {
  ...linkStyle,
  background: 'var(--color-primary)',
  color: 'var(--color-white)',
  fontWeight: 600,
};

const headingStyle: React.CSSProperties = {
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--color-gray-400)',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
  padding: '8px 12px 4px',
};

export default function AdminNav() {
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path;

  return (
    <nav style={sidebarStyle}>
      <div style={headingStyle}>Admin</div>
      <Link to="/admin/users" style={isActive('/admin/users') ? linkActiveStyle : linkStyle}>
        Users
      </Link>
      <Link to="/admin/health" style={isActive('/admin/health') ? linkActiveStyle : linkStyle}>
        Health
      </Link>
      <Link to="/admin/backups" style={isActive('/admin/backups') ? linkActiveStyle : linkStyle}>
        Backups
      </Link>
      <Link to="/admin/logs" style={isActive('/admin/logs') ? linkActiveStyle : linkStyle}>
        Logs
      </Link>
    </nav>
  );
}
