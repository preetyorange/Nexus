import React, { useState } from 'react';
import { Mail, Lock, User, ArrowRight, Sparkles } from 'lucide-react';

interface AuthProps {
  onAuthSuccess: (token: string, user: { email: string; full_name?: string }) => void;
}

export default function Auth({ onAuthSuccess }: AuthProps) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isRegister) {
        // Register flow
        const regRes = await fetch('http://localhost:8000/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, full_name: fullName }),
        });

        if (!regRes.ok) {
          const errData = await regRes.json();
          throw new Error(errData.detail || 'Registration failed');
        }
      }

      // Login flow (for both new register and returning users)
      const formData = new URLSearchParams();
      formData.append('username', email);
      formData.append('password', password);

      const loginRes = await fetch('http://localhost:8000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
      });

      if (!loginRes.ok) {
        const errData = await loginRes.json();
        throw new Error(errData.detail || 'Authentication failed');
      }

      const data = await loginRes.json();
      onAuthSuccess(data.access_token, data.user);
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-glow-1"></div>
      <div className="auth-glow-2"></div>
      
      <div className="auth-card">
        <div className="auth-header">
          <div className="user-avatar" style={{ width: '48px', height: '48px', marginBottom: '8px' }}>
            <Sparkles size={22} color="#fff" />
          </div>
          <h1 className="auth-logo-text">Nexus Email</h1>
          <p className="auth-subtitle">
            {isRegister 
              ? 'Create your productivity workspace' 
              : 'Sign in to access your priority inbox'
            }
          </p>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          {isRegister && (
            <div className="form-group">
              <label className="form-label" htmlFor="fullName">Full Name</label>
              <div className="form-input-container">
                <User size={18} className="text-muted" />
                <input
                  id="fullName"
                  type="text"
                  className="form-input"
                  placeholder="John Doe"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="email">Email Address</label>
            <div className="form-input-container">
              <Mail size={18} className="text-muted" />
              <input
                id="email"
                type="email"
                className="form-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">Password</label>
            <div className="form-input-container">
              <Lock size={18} className="text-muted" />
              <input
                id="password"
                type="password"
                className="form-input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <button type="submit" className="form-submit-btn" disabled={loading}>
            {loading ? 'Processing...' : (isRegister ? 'Create Account' : 'Get Started')}
            {!loading && <ArrowRight size={16} />}
          </button>
        </form>

        <div className="auth-footer">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <span className="auth-link" onClick={() => setIsRegister(false)}>
                Log In
              </span>
            </>
          ) : (
            <>
              New to Nexus?{' '}
              <span className="auth-link" onClick={() => setIsRegister(true)}>
                Sign Up
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
