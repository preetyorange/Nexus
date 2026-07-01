import { useState, useEffect } from 'react';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import Analytics from './components/Analytics';

interface User {
  email: string;
  full_name?: string;
}

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<'dashboard' | 'analytics'>('dashboard');
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Check token validity on mount
  useEffect(() => {
    const verifyToken = async () => {
      if (!token) {
        setCheckingAuth(false);
        return;
      }
      try {
        const res = await fetch('http://localhost:8000/api/auth/me', {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) {
          const userData = await res.ok ? await res.json() : null;
          setUser(userData);
        } else {
          // Token expired or invalid
          handleLogout();
        }
      } catch (err) {
        console.error('Verify token failed:', err);
      } finally {
        setCheckingAuth(false);
      }
    };
    verifyToken();
  }, [token]);

  const handleAuthSuccess = (newToken: string, activeUser: User) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
    setUser(activeUser);
    setView('dashboard');
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    setView('dashboard');
  };

  if (checkingAuth) {
    return (
      <div className="auth-page">
        <p className="text-secondary" style={{ fontSize: '0.9rem' }}>
          Configuring workspace parameters...
        </p>
      </div>
    );
  }

  if (!token || !user) {
    return <Auth onAuthSuccess={handleAuthSuccess} />;
  }

  if (view === 'analytics') {
    return <Analytics token={token} onBack={() => setView('dashboard')} />;
  }

  return (
    <Dashboard
      token={token}
      user={user}
      onLogout={handleLogout}
      onOpenAnalytics={() => setView('analytics')}
    />
  );
}
