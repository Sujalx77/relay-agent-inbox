import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { Brand } from './components/Brand';
import { Desk } from './components/Desk';
import { api } from './lib/api';
import { registerServiceWorker } from './lib/push';
import type { AuthState } from './types';

export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const result = await api<AuthState>('/api/auth/status');
      setAuth(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Relay could not reach the server.');
    }
  }, []);

  useEffect(() => {
    registerServiceWorker();
    void load();
  }, [load]);

  const handleSignedOut = useCallback(() => {
    setAuth({ configured: true, authenticated: false });
  }, []);

  const handleApiKeyChange = useCallback((apiKey: string) => {
    setAuth((previous) => (previous ? { ...previous, apiKey } : previous));
  }, []);

  if (loadError) {
    return (
      <div className="boot-screen">
        <Brand />
        <h1>Relay is taking a moment.</h1>
        <p>{loadError}</p>
        <button type="button" className="btn btn-primary" onClick={() => void load()}>
          <RefreshCw size={17} />
          Try again
        </button>
      </div>
    );
  }

  if (auth === null) {
    return (
      <div className="boot-screen" aria-busy="true">
        <Brand />
        <LoaderCircle size={24} className="spin" />
        <p>Opening your desk…</p>
      </div>
    );
  }

  if (!auth.configured) {
    return (
      <AuthScreen
        initialMode="setup"
        setupKeyRequired={Boolean(auth.setupKeyRequired)}
        onDone={setAuth}
      />
    );
  }

  if (!auth.authenticated) {
    return <AuthScreen initialMode="login" onDone={setAuth} />;
  }

  return <Desk auth={auth} onSignedOut={handleSignedOut} onApiKeyChange={handleApiKeyChange} />;
}
