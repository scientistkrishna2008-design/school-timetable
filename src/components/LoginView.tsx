import { useEffect, useRef, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import type { AuthUser } from '../../shared/types.js';

interface AuthConfigResponse {
  googleClientId: string;
  devPreviewEnabled: boolean;
  allowedAccountsCount: number;
}

interface LoginViewProps {
  onAuthenticated: (user: AuthUser) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (opts: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_black' | 'filled_blue';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: string;
            }
          ) => void;
        };
      };
    };
  }
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [devEmail, setDevEmail] = useState('coordinator@school.edu');
  const googleBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/config')
      .then((r) => r.json())
      .then((data: AuthConfigResponse) => {
        if (active) setAuthConfig(data);
      })
      .catch(() => {
        if (active) setError('Unable to reach authentication server.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authConfig?.googleClientId) return;

    const initGoogle = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: authConfig.googleClientId,
        callback: async (response) => {
          if (!response.credential) {
            setError('Google did not return a credential.');
            return;
          }
          setError(null);
          setLoading(true);
          try {
            const res = await fetch('/api/auth/google', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: response.credential }),
            });
            const data = (await res.json()) as { user?: AuthUser; error?: string };
            if (!res.ok || !data.user) {
              setError(data.error || 'Access denied.');
              return;
            }
            onAuthenticated(data.user);
          } catch {
            setError('Network error while verifying Google sign-in.');
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 374,
        text: 'signin_with',
      });
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    script.onerror = () => setError('Failed to load Google Sign-In script.');
    document.head.appendChild(script);
  }, [authConfig, onAuthenticated]);

  const handleDevPreviewLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: devEmail }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || 'Sign-in rejected.');
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError('Failed to connect to authentication server.');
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
          Google Sign-In only. Access is restricted to coordinator accounts verified in{' '}
          <code className="mono">config/allowedAccounts.ts</code>.
        </p>

        {error && (
          <div className="notice" style={{ borderColor: '#111111', background: '#f5f5f5' }}>
            <strong>Sign-In Blocked:</strong> {error}
          </div>
        )}

        {!authConfig ? (
          <p className="muted" style={{ fontSize: 13 }}>
            Loading authentication settings...
          </p>
        ) : authConfig.googleClientId ? (
          <div>
            <div ref={googleBtnRef} style={{ minHeight: 44 }} />
            {loading && (
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Verifying Google account against allowlist...
              </p>
            )}
          </div>
        ) : (
          <div>
            <div className="notice">
              <strong>Google OAuth Client ID not configured yet.</strong>
              <br />
              Set <code className="mono">GOOGLE_CLIENT_ID</code> in <code className="mono">.env</code> to
              enable live Google Sign-In.
            </div>

            {authConfig.devPreviewEnabled && (
              <form onSubmit={handleDevPreviewLogin} style={{ marginTop: 16 }}>
                <label className="field" style={{ marginBottom: 12 }}>
                  <span className="field-label">
                    Local Dev Preview (verifies against config/allowedAccounts.ts)
                  </span>
                  <input
                    className="input"
                    type="email"
                    value={devEmail}
                    onChange={(e) => setDevEmail(e.target.value)}
                    placeholder="coordinator@school.edu"
                    required
                  />
                </label>
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={loading}
                  style={{ width: '100%' }}
                >
                  <ShieldCheck size={15} />
                  {loading ? 'Verifying...' : 'Verify & Sign In (Dev Preview)'}
                </button>
              </form>
            )}
          </div>
        )}

        <div
          style={{
            marginTop: 24,
            paddingTop: 14,
            borderTop: '1px solid #e5e5e5',
            fontSize: 11.5,
            color: '#595959',
          }}
        >
          Verified accounts configured in code: {authConfig?.allowedAccountsCount ?? '—'}
        </div>
      </div>
    </div>
  );
}
