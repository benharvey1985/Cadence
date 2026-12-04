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

export default function Register() {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await register({ email, password, name: name || undefined });
      navigate('/plans', { replace: true });
    } catch (err: unknown) {
      const apiError = err as { message?: string } | null;
      setError(apiError?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="cadence-auth-form">
        <p style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-gray-500)', marginBottom: '10px' }}>
          Start training
        </p>
        <h1 style={{ fontSize: '28px', lineHeight: 1.15, fontWeight: 700, marginBottom: '6px' }}>
          Create your account
        </h1>
        <p style={{ fontSize: '14px', lineHeight: 1.55, color: 'var(--color-gray-600)', marginBottom: '28px' }}>
          Set a race date and Cadence writes the weeks between here and there.
        </p>

        {error && <div style={formErrorStyle} role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '16px' }}>
            <label style={fieldLabelStyle} htmlFor="name">Name <span style={{ color: 'var(--color-gray-400)', fontWeight: 400 }}>(optional)</span></label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="name"
              className="cadence-operate-input"
              style={textInputStyle}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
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

          <div style={{ marginBottom: '16px' }}>
            <label style={fieldLabelStyle} htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              minLength={8}
              autoComplete="new-password"
              className="cadence-operate-input"
              style={textInputStyle}
            />
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={fieldLabelStyle} htmlFor="confirmPassword">Confirm password</label>
            <input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              required
              autoComplete="new-password"
              className="cadence-operate-input"
              style={textInputStyle}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{ ...submitButtonStyle, ...(loading ? { opacity: 0.6, cursor: 'not-allowed' } : {}) }}
          >
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '22px', fontSize: '13px', color: 'var(--color-gray-500)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--color-primary)', fontWeight: 600, textDecoration: 'none' }}>
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
