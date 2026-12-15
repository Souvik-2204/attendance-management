import { useState } from 'react';
import { Clock, Lock, ShieldCheck, User } from 'lucide-react';
import { apiRequest, setStoredToken } from '../api/client';

export default function LoginPage({ onLoginSuccess }) {
  const [role, setRole] = useState('worker');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = role === 'owner' ? '/api/auth/owner/login' : '/api/auth/worker/login';
      const payload =
        role === 'owner'
          ? { username: identifier.trim(), password }
          : { workerId: identifier.trim(), password };

      const data = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setStoredToken(data.token);
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand">
          <div className="brand-icon">
            <Clock size={20} />
          </div>
          <div>
            <h1 className="brand-title">Attendance &amp; Payroll</h1>
            <p className="brand-subtitle">Employee Attendance &amp; Salary Management</p>
          </div>
        </div>

        <div className="role-switch" role="tablist" aria-label="Login Role">
          <button
            type="button"
            className={role === 'worker' ? 'active' : ''}
            onClick={() => {
              setRole('worker');
              setError('');
              setIdentifier('');
              setPassword('');
            }}
          >
            Worker Login
          </button>
          <button
            type="button"
            className={role === 'owner' ? 'active' : ''}
            onClick={() => {
              setRole('owner');
              setError('');
              setIdentifier('');
              setPassword('');
            }}
          >
            Owner Login
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="login-identifier">
              {role === 'owner' ? 'Owner Username' : 'Worker ID'}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-identifier"
                className="input"
                type="text"
                autoComplete="username"
                placeholder={role === 'owner' ? 'Enter owner username' : 'e.g. EMP001'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field" style={{ marginBottom: 16 }}>
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            className="btn btn-primary"
            style={{ width: '100%' }}
            type="submit"
            disabled={loading}
          >
            {role === 'owner' ? <ShieldCheck size={17} /> : <User size={17} />}
            {loading
              ? 'Signing in...'
              : role === 'owner'
                ? 'Sign In as Owner'
                : 'Sign In as Worker'}
          </button>
        </form>

        <p
          style={{
            marginTop: 16,
            marginBottom: 0,
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Lock size={14} />
          {role === 'worker'
            ? 'Workers receive their Worker ID and password from the Owner.'
            : 'Single Owner administrative access only.'}
        </p>
      </div>
    </div>
  );
}
