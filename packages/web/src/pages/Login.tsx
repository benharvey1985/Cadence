import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  AuthShell,
  fieldLabelStyle,
  formErrorStyle,
  submitButtonStyle,
  textInputStyle,
} from '../components/ui';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard', { replace: true });
    } catch (err: unknown) {
      const apiError = err as { message?: string } | null;
      setError(apiError?.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="cadence-auth-form">
        <p style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-gray-500)', marginBottom: '10px' }}>
          Welcome back
        </p>
        <h1 style={{ fontSize: '28px', lineHeight: 1.15, fontWeight: 700, marginBottom: '6px' }}>
          Sign in to Cadence
        </h1>
        <p style={{ fontSize: '14px', lineHeight: 1.55, color: 'var(--color-gray-600)', marginBottom: '28px' }}>
          Pick up this week&rsquo;s sessions.
        </p>

        {error && <div style={formErrorStyle} role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '18px' }}>
            <label style={fieldLabelStyle} htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
              className="cadence-operate-input"
              style={textInputStyle}
              autoFocus
            />
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={fieldLabelStyle} htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              autoComplete="current-password"
              className="cadence-operate-input"
              style={textInputStyle}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{ ...submitButtonStyle, ...(loading ? { opacity: 0.6, cursor: 'not-allowed' } : {}) }}
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '22px', fontSize: '13px', color: 'var(--color-gray-500)' }}>
          Don&rsquo;t have an account?{' '}
          <Link to="/register" style={{ color: 'var(--color-primary)', fontWeight: 600, textDecoration: 'none' }}>
            Create one
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
