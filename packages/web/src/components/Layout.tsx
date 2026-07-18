import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface LayoutProps {
  children: ReactNode;
}

const navStyle: Record<string, React.CSSProperties> = {
  nav: {
    display: 'flex',
    alignItems: 'center',
    gap: '24px',
    padding: '12px 24px',
    background: 'var(--color-white)',
    borderBottom: '1px solid var(--color-gray-200)',
    boxShadow: 'var(--shadow-sm)',
  },
  logo: {
    fontWeight: 700,
    fontSize: '18px',
    color: 'var(--color-primary)',
    textDecoration: 'none',
  },
  link: {
    color: 'var(--color-gray-600)',
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: 500,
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
};

export default function Layout({ children }: LayoutProps) {
  return (
    <div>
      <nav style={navStyle.nav}>
        <Link to="/dashboard" style={navStyle.logo}>
          Cadence
        </Link>
        <Link to="/dashboard" style={navStyle.link}>
          Dashboard
        </Link>
        <Link to="/week" style={navStyle.link}>
          Week
        </Link>
        <Link to="/log" style={navStyle.logButton}>
          Log Workout
        </Link>
      </nav>
      <main style={{ padding: '24px', maxWidth: '960px', margin: '0 auto' }}>
        {children}
      </main>
    </div>
  );
}
