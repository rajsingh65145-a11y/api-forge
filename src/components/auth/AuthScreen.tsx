import { useState, type FormEvent } from 'react';
import { AlertCircle, Lock, Mail, User, Zap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, Input } from '../common';
import './AuthScreen.css';

type AuthMode = 'login' | 'register';

export function AuthScreen() {
  const { login, register, authError, clearAuthError } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    clearAuthError();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="af-auth-page">
      <Card className="af-auth-card" padding="lg">
        <div className="af-auth-brand">
          <div className="af-auth-brand__logo">
            <Zap size={20} />
          </div>
          <div>
            <h1 className="af-auth-brand__title">APIForge</h1>
            <p className="af-auth-brand__subtitle">
              {mode === 'login'
                ? 'Sign in to access your workspace'
                : 'Create an account to sync your workspace'}
            </p>
          </div>
        </div>

        <div className="af-auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`af-auth-tab ${mode === 'login' ? 'af-auth-tab--active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`af-auth-tab ${mode === 'register' ? 'af-auth-tab--active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Create Account
          </button>
        </div>

        {authError && (
          <div className="af-auth-error" role="alert">
            <AlertCircle size={15} />
            <span>{authError}</span>
          </div>
        )}

        <form className="af-auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <Input
              id="auth-name"
              label="Full Name"
              type="text"
              placeholder="Alice Developer"
              leftIcon={<User size={15} />}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              autoComplete="name"
            />
          )}

          <Input
            id="auth-email"
            label="Email Address"
            type="email"
            placeholder="you@example.com"
            leftIcon={<Mail size={15} />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />

          <Input
            id="auth-password"
            label="Password"
            type="password"
            placeholder={
              mode === 'register'
                ? 'Min 8 chars, include letters & numbers'
                : 'Enter your password'
            }
            leftIcon={<Lock size={15} />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={mode === 'register' ? 8 : 1}
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
          />

          <Button
            type="submit"
            variant="primary"
            disabled={submitting}
            className="af-auth-submit"
          >
            {submitting
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
