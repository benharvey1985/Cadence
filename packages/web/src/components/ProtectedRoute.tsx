import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const containerStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh',
};

const errorStyle: React.CSSProperties = {
  textAlign: 'center' as const, padding: '24px', maxWidth: '400px',
};

const errorTitle: React.CSSProperties = {
  fontSize: '18px', fontWeight: 600, color: '#991b1b', marginBottom: '8px',
};

const errorMsg: React.CSSProperties = {
  fontSize: '14px', color: 'var(--color-gray-600)', lineHeight: 1.5,
};

export default function ProtectedRoute() {
  const { isAuthenticated, isLoading, authError } = useAuth();

  if (isLoading) {
    return (
      <div style={containerStyle}>
        <p style={{ color: 'var(--color-gray-500)', fontSize: '14px' }}>Loading...</p>
      </div>
    );
  }

  if (authError) {
    return (
      <div style={containerStyle}>
        <div style={errorStyle}>
          <div style={errorTitle}>Connection Error</div>
          <div style={errorMsg}>
            {authError.message}. Please try again later.
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
