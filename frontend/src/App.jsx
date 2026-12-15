import { useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from './api/client';
import LoginPage from './components/LoginPage';
import OwnerPanel from './components/OwnerPanel';
import WorkerPanel from './components/WorkerPanel';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }

    apiRequest('/api/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => {
        setStoredToken('');
        setUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  function handleLogout() {
    setStoredToken('');
    setUser(null);
  }

  if (checkingAuth) {
    return (
      <div className="login-page">
        <div className="card">Restoring session...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={setUser} />;
  }

  if (user.role === 'owner') {
    return <OwnerPanel user={user} onLogout={handleLogout} />;
  }

  return <WorkerPanel user={user} onLogout={handleLogout} />;
}
