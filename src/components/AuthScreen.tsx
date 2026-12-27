import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Monitor,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { AuthState } from '../types';
import { Brand } from './Brand';

interface AuthScreenProps {
  initialMode: 'setup' | 'login';
  setupKeyRequired?: boolean;
  onDone: (auth: AuthState) => void;
}

export function AuthScreen({ initialMode, setupKeyRequired = false, onDone }: AuthScreenProps) {
  const [mode, setMode] = useState<'setup' | 'login'>(initialMode);
  const [name, setName] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canSwitchToLogin, setCanSwitchToLogin] = useState(false);

  const isSetup = mode === 'setup';

  function switchToLogin() {
    setMode('login');
    setPasscode('');
    setConfirm('');
    setError(null);
    setCanSwitchToLogin(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCanSwitchToLogin(false);

    if (isSetup) {
      if (setupKeyRequired && !setupKey.trim()) {
        setError('Enter the setup key from your host settings.');
        return;
      }
      if (!name.trim()) {
        setError('Tell Relay what to call you.');
        return;
      }
      if (passcode.length < 6) {
        setError('Use a passcode with at least 6 characters.');
        return;
      }
      if (passcode !== confirm) {
        setError('The two passcodes do not match.');
        return;
      }
    } else if (!passcode) {
      setError('Enter your passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const result = isSetup
        ? await api<AuthState>('/api/auth/setup', {
            method: 'POST',
            body: { name: name.trim(), passcode, setupKey: setupKey.trim() },
          })
        : await api<AuthState>('/api/auth/login', {
            method: 'POST',
            body: { passcode },
          });
      onDone(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        setCanSwitchToLogin(true);
      } else {
        setError(err instanceof Error ? err.message : 'Could not continue. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-story">
        <div className="auth-story-inner">
          <Brand className="auth-brand" />

          <div className="story-copy">
            <p className="eyebrow eyebrow-light">Your agent inbox</p>
            <h1>
              Your agents check in. <em>You decide.</em>
            </h1>
            <p className="story-lead">
              Questions, approval requests and finished work from every AI agent. On your PC and on your Android
              phone.
            </p>
          </div>

          <div className="story-demo" aria-hidden="true">
            <div className="demo-glow" />
            <div className="demo-head">
              <span className="demo-pill">
                <ShieldCheck size={13} /> Approval
              </span>
              <span className="demo-from">coding-agent · now</span>
            </div>
            <p className="demo-title">Run the database migration?</p>
            <p className="demo-body">
              This adds a <code>last_seen</code> column to the users table.
            </p>
            <div className="demo-actions">
              <span className="demo-btn demo-ghost">Deny</span>
              <span className="demo-btn demo-solid">Allow</span>
            </div>
          </div>

          <div className="story-points">
            <div>
              <Monitor size={17} />
              <span>Works on PC</span>
            </div>
            <div>
              <Smartphone size={17} />
              <span>Alerts on Android</span>
            </div>
            <div>
              <ShieldCheck size={17} />
              <span>You stay in control</span>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-card">
          <div className="mobile-auth-brand">
            <Brand />
          </div>

          <p className="eyebrow">{isSetup ? 'Set up your desk' : 'Welcome back'}</p>
          <h2>{isSetup ? 'A calm place for agent updates.' : 'Good to see you.'}</h2>
          <p className="auth-sub">
            {isSetup
              ? 'Create one passcode. Use the same passcode on your PC and on your phone.'
              : 'Enter your passcode to open your inbox.'}
          </p>

          <form onSubmit={handleSubmit} noValidate>
            {isSetup && setupKeyRequired && (
              <div className="field">
                <label htmlFor="auth-setup-key">Setup key</label>
                <input
                  id="auth-setup-key"
                  type="password"
                  value={setupKey}
                  onChange={(event) => setSetupKey(event.target.value)}
                  placeholder="From your host Environment settings"
                  autoComplete="off"
                  maxLength={256}
                  autoFocus
                />
              </div>
            )}

            {isSetup && (
              <div className="field">
                <label htmlFor="auth-name">Your name</label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Aisha"
                  autoComplete="given-name"
                  maxLength={40}
                  autoFocus
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-passcode">Passcode</label>
              <div className="input-wrap">
                <input
                  id="auth-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  value={passcode}
                  onChange={(event) => setPasscode(event.target.value)}
                  placeholder={isSetup ? 'At least 6 characters' : 'Your passcode'}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  maxLength={128}
                  autoFocus={!isSetup}
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  onClick={() => setShowPasscode((value) => !value)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                >
                  {showPasscode ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {isSetup && (
              <div className="field">
                <label htmlFor="auth-confirm">Confirm passcode</label>
                <input
                  id="auth-confirm"
                  type={showPasscode ? 'text' : 'password'}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  placeholder="Type it again"
                  autoComplete="new-password"
                  maxLength={128}
                />
              </div>
            )}

            {error && (
              <div className="form-error" role="alert">
                <AlertCircle size={17} />
                <span>{error}</span>
              </div>
            )}

            {canSwitchToLogin && (
              <button type="button" className="text-link auth-switch" onClick={switchToLogin}>
                Go to sign in <ArrowRight size={15} />
              </button>
            )}

            <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={submitting}>
              {submitting ? <LoaderCircle size={19} className="spin" /> : <BellRing size={19} />}
              {submitting ? 'Opening…' : isSetup ? 'Create my inbox' : 'Open my inbox'}
              {!submitting && <ArrowRight size={18} />}
            </button>
          </form>

          <p className="auth-note">
            <Lock size={13} />
            {isSetup
              ? 'Your passcode is stored as a secure hash. Relay only asks for it on a new device.'
              : 'New device? Sign in with the passcode you created during setup.'}
          </p>
        </div>

        <p className="auth-foot">Relay keeps your inbox and decisions on your own server.</p>
      </section>
    </div>
  );
}
