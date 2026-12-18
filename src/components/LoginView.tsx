import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import type { AuthUser } from '../../shared/types.js';

interface LoginViewProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, password }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || 'Invalid ID or password.');
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError('Unable to reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Lock size={20} />
          <span className="mono" style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em' }}>
            COORDINATOR PORTAL
          </span>
        </div>

        <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
          School Timetable Generator
        </h1>
        <p style={{ margin: '0 0 22px', fontSize: 13, color: '#555555' }}>
          Sign in with your coordinator ID and password.
        </p>

        {error && (
          <div className="notice" style={{ borderColor: '#111111', background: '#f5f5f5' }}>
            <strong>Sign-In Failed:</strong> {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label className="field" style={{ marginBottom: 14 }}>
            <span className="field-label">Coordinator ID</span>
            <input
              className="input"
              type="text"
              autoComplete="username"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="Enter your ID"
              required
            />
          </label>

          <label className="field" style={{ marginBottom: 18 }}>
            <span className="field-label">Password</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </label>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={loading}
            style={{ width: '100%' }}
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
