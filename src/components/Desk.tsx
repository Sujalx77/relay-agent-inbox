import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  disablePush,
  enablePush,
  getSubscriptionEndpoint,
  readPushState,
  syncExistingSubscription,
} from '../lib/push';
import { pushPillLabel } from '../lib/pushText';
import { isUpdate } from '../lib/notificationMeta';
import type {
  AgentNotification,
  AuthState,
  BusyState,
  DecisionAction,
  NotificationType,
  Page,
  PushState,
  Tab,
  ToastItem,
  ToastTone,
} from '../types';
import { AlertsModal } from './AlertsModal';
import { Brand } from './Brand';
import { ConnectPage } from './ConnectPage';
import { DetailDrawer } from './DetailDrawer';
import { InboxView } from './InboxView';
import { MobileNav } from './MobileNav';
import { Sidebar } from './Sidebar';
import { ToastStack } from './ToastStack';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface DeskProps {
  auth: AuthState;
  onSignedOut: () => void;
  onApiKeyChange: (apiKey: string) => void;
}

const DECISION_TOASTS: Record<DecisionAction, string> = {
  approve: 'Approved. Your agent can continue.',
  deny: 'Denied. Your agent was told no.',
  answer: 'Answer sent to your agent.',
  read: 'Marked as read.',
  unread: 'Marked as unread.',
};

const CREATED_TOASTS: Record<NotificationType, string> = {
  approval: 'Approval request',
  question: 'New question',
  finished: 'Work finished',
  info: 'New update',
  error: 'Agent error',
};

export function Desk({ auth, onSignedOut, onApiKeyChange }: DeskProps) {
  const userName = auth.user?.name ?? 'there';
  const [notifications, setNotifications] = useState<AgentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('needs');
  const [page, setPage] = useState<Page>('inbox');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<BusyState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pushState, setPushState] = useState<PushState>('checking');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [live, setLive] = useState(true);
  const [testing, setTesting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const initialTabSetRef = useRef(false);
  const pushStateRef = useRef<PushState>('checking');
  const toastSeqRef = useRef(0);
  const seenSseRef = useRef<Set<string>>(new Set());
  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const testPendingRef = useRef(false);
  const reconnectRef = useRef<() => void>(() => undefined);

  const toast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = (toastSeqRef.current += 1);
    setToasts((previous) => [...previous.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((item) => item.id !== id));
    }, 4800);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const updatePushState = useCallback((state: PushState) => {
    pushStateRef.current = state;
    setPushState(state);
  }, []);

  const decide = useCallback(
    async (
      id: string,
      action: DecisionAction,
      reply?: string,
      options?: { silent?: boolean }
    ): Promise<AgentNotification> => {
      setBusy({ id, action });
      try {
        const updated = await api<AgentNotification>(`/api/notifications/${id}/decide`, {
          method: 'POST',
          body: { action, reply },
        });
        setNotifications((previous) => previous.map((item) => (item.id === id ? updated : item)));
        if (!options?.silent) {
          toast(DECISION_TOASTS[action], action === 'deny' || action === 'read' ? 'info' : 'success');
        }
        return updated;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onSignedOut();
        } else {
          toast(error instanceof Error ? error.message : 'Could not save that. Try again.', 'error');
        }
        throw error;
      } finally {
        setBusy((previous) => (previous && previous.id === id && previous.action === action ? null : previous));
      }
    },
    [onSignedOut, toast]
  );

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ notifications: AgentNotification[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSignedOut();
    }
  }, [onSignedOut]);

  const openNotification = useCallback(
    (item: AgentNotification) => {
      setSelectedId(item.id);
      if (isUpdate(item.type) && item.status === 'unread') {
        void decide(item.id, 'read', undefined, { silent: true }).catch(() => undefined);
      }
    },
    [decide]
  );

  /* First load. Opens a deep-linked request from a push notification, if present. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api<{ notifications: AgentNotification[] }>('/api/notifications');
        if (cancelled) return;
        setNotifications(res.notifications);
        setLoading(false);

        const openId = new URLSearchParams(window.location.search).get('open');
        const needsCount = res.notifications.filter((item) => item.status === 'open').length;
        const unreadCount = res.notifications.filter((item) => isUpdate(item.type) && item.status === 'unread').length;

        if (!initialTabSetRef.current) {
          initialTabSetRef.current = true;
          if (!openId) setTab(needsCount > 0 ? 'needs' : unreadCount > 0 ? 'updates' : 'needs');
        }

        if (openId) {
          window.history.replaceState({}, '', window.location.pathname);
          const item = res.notifications.find((entry) => entry.id === openId);
          if (item) {
            setPage('inbox');
            setTab(isUpdate(item.type) ? 'updates' : item.status === 'open' ? 'needs' : 'resolved');
            setSelectedId(item.id);
            if (isUpdate(item.type) && item.status === 'unread') {
              void decide(item.id, 'read', undefined, { silent: true }).catch(() => undefined);
            }
          }
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          onSignedOut();
          return;
        }
        setLoading(false);
        toast('Could not load your inbox. Check your connection and try again.', 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [decide, onSignedOut, toast]);

  /* Real-time updates from the server. Reconnects by itself after sleep, background or network loss. */
  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      setLive(false);
      return;
    }
    let source: EventSource | null = null;
    let retryTimer = 0;
    let retryDelay = 1000;
    let closed = false;
    let openedOnce = false;

    const handleCreated = (event: Event) => {
      let item: AgentNotification;
      try {
        item = JSON.parse((event as MessageEvent).data) as AgentNotification;
      } catch {
        return;
      }
      if (seenSseRef.current.has(item.id)) return;
      seenSseRef.current.add(item.id);
      setNotifications((previous) =>
        previous.some((entry) => entry.id === item.id) ? previous : [item, ...previous]
      );
      setNow(Date.now());
      // The button that sends a test request shows its own toast. Do not show two.
      const isOwnTest = testPendingRef.current && item.source === 'Relay demo';
      if (!isOwnTest) {
        toast(`${CREATED_TOASTS[item.type]} from ${item.source}`, item.type === 'error' ? 'error' : 'info');
      }

      if (
        pushStateRef.current !== 'on' &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.visibilityState === 'hidden'
      ) {
        try {
          new Notification(item.title, {
            body: `${item.source}: ${item.body || 'Open Relay to see the update.'}`,
            icon: '/icons/icon-192.png',
            tag: `relay-${item.id}`,
          });
        } catch {
          // The in-app toast still shows when the browser blocks local notifications.
        }
      }
    };

    const handleUpdated = (event: Event) => {
      let item: AgentNotification;
      try {
        item = JSON.parse((event as MessageEvent).data) as AgentNotification;
      } catch {
        return;
      }
      setNotifications((previous) => {
        if (!previous.some((entry) => entry.id === item.id)) return [item, ...previous];
        return previous.map((entry) => (entry.id === item.id ? item : entry));
      });
    };

    const handleDeleted = (event: Event) => {
      let id = '';
      try {
        id = (JSON.parse((event as MessageEvent).data) as { id?: string }).id ?? '';
      } catch {
        return;
      }
      if (!id) return;
      setNotifications((previous) => previous.filter((entry) => entry.id !== id));
      setSelectedId((previous) => (previous === id ? null : previous));
    };

    const connect = () => {
      if (closed) return;
      window.clearTimeout(retryTimer);
      if (source) {
        source.onopen = null;
        source.onerror = null;
        source.removeEventListener('created', handleCreated);
        source.removeEventListener('updated', handleUpdated);
        source.removeEventListener('deleted', handleDeleted);
        source.close();
      }
      const next = new EventSource('/api/events');
      source = next;
      next.onopen = () => {
        if (closed || source !== next) return;
        retryDelay = 1000;
        setLive(true);
        // Catch up on anything that arrived while the app was away.
        if (openedOnce) void refresh();
        openedOnce = true;
      };
      next.onerror = () => {
        if (closed || source !== next) return;
        setLive(false);
        next.onopen = null;
        next.onerror = null;
        next.close();
        retryTimer = window.setTimeout(() => {
          retryDelay = Math.min(retryDelay * 2, 10000);
          connect();
        }, retryDelay);
      };
      next.addEventListener('created', handleCreated);
      next.addEventListener('updated', handleUpdated);
      next.addEventListener('deleted', handleDeleted);
    };

    reconnectRef.current = connect;
    connect();

    return () => {
      closed = true;
      reconnectRef.current = () => undefined;
      window.clearTimeout(retryTimer);
      if (source) {
        source.onopen = null;
        source.onerror = null;
        source.removeEventListener('created', handleCreated);
        source.removeEventListener('updated', handleUpdated);
        source.removeEventListener('deleted', handleDeleted);
        source.close();
      }
    };
  }, [refresh, toast]);

  const resyncPush = useCallback(async () => {
    const state = await readPushState();
    updatePushState(state);
    if (state === 'on') {
      const stillOn = await syncExistingSubscription();
      if (!stillOn) updatePushState('off');
    }
  }, [updatePushState]);

  /* Push status for this device. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const state = await readPushState();
      if (cancelled) return;
      updatePushState(state);
      if (state === 'on') {
        const stillOn = await syncExistingSubscription();
        if (!cancelled && !stillOn) updatePushState('off');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [updatePushState]);

  /* Sync when the app wakes up, because Android pauses background connections. */
  useEffect(() => {
    function handleWake() {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      void refresh();
      void resyncPush();
      reconnectRef.current();
    }
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('focus', handleWake);
    window.addEventListener('online', handleWake);
    window.addEventListener('pageshow', handleWake);
    return () => {
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('focus', handleWake);
      window.removeEventListener('online', handleWake);
      window.removeEventListener('pageshow', handleWake);
    };
  }, [refresh, resyncPush]);

  /* Keep "4m ago" labels fresh. */
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  /* Close the open item if another device removed it. */
  useEffect(() => {
    if (loading || !selectedId) return;
    if (!notifications.some((item) => item.id === selectedId)) setSelectedId(null);
  }, [loading, notifications, selectedId]);

  /* Install prompt for the web app. */
  useEffect(() => {
    function handlePrompt(event: Event) {
      event.preventDefault();
      installPromptRef.current = event as BeforeInstallPromptEvent;
      setCanInstall(true);
    }
    function handleInstalled() {
      installPromptRef.current = null;
      setCanInstall(false);
    }
    window.addEventListener('beforeinstallprompt', handlePrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const needs = useMemo(
    () => notifications.filter((item) => item.status === 'open').sort((a, b) => a.createdAt - b.createdAt),
    [notifications]
  );
  const updates = useMemo(
    () => notifications.filter((item) => isUpdate(item.type)).sort((a, b) => b.createdAt - a.createdAt),
    [notifications]
  );
  const resolved = useMemo(
    () =>
      notifications
        .filter((item) => item.status === 'approved' || item.status === 'denied' || item.status === 'answered')
        .sort((a, b) => (b.decidedAt ?? b.updatedAt) - (a.decidedAt ?? a.updatedAt)),
    [notifications]
  );
  const unreadUpdates = useMemo(() => updates.filter((item) => item.status === 'unread').length, [updates]);
  const items = tab === 'needs' ? needs : tab === 'updates' ? updates : resolved;
  const selected = useMemo(
    () => notifications.find((item) => item.id === selectedId) ?? null,
    [notifications, selectedId]
  );

  useEffect(() => {
    if (loading) return;
    const total = notifications.length;
    document.title = needs.length > 0 ? `(${needs.length}) Relay — Needs you` : total > 0 ? 'Relay — Your agent inbox' : 'Relay — Your agents check in. You decide.';
  }, [loading, needs.length, notifications.length]);

  const handleTab = useCallback((next: Tab) => {
    setPage('inbox');
    setTab(next);
    setSelectedId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConnect = useCallback(() => {
    setPage('connect');
    setSelectedId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEnablePush = useCallback(async () => {
    updatePushState('working');
    try {
      const state = await enablePush();
      updatePushState(state);
      if (state === 'on') {
        toast('Alerts are on for this device.', 'success');
      } else if (state === 'denied') {
        toast('Your browser blocked alerts. Allow them in site settings.', 'error');
      } else if (state === 'unsupported') {
        toast('This browser does not support push alerts.', 'error');
      } else {
        toast('Alerts stay off. Allow notifications when your browser asks.', 'info');
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onSignedOut();
        return;
      }
      updatePushState(await readPushState());
      toast(error instanceof Error ? error.message : 'Could not start alerts. Try again.', 'error');
    }
  }, [onSignedOut, toast, updatePushState]);

  const handleDisablePush = useCallback(async () => {
    updatePushState('working');
    try {
      const state = await disablePush();
      updatePushState(state);
      toast('Alerts are off for this device.', 'info');
    } catch (error) {
      updatePushState(await readPushState());
      toast(error instanceof Error ? error.message : 'Could not turn off alerts. Try again.', 'error');
    }
  }, [toast, updatePushState]);

  const handleInstall = useCallback(async () => {
    const prompt = installPromptRef.current;
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice.catch(() => undefined);
    installPromptRef.current = null;
    setCanInstall(false);
  }, []);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    const endpoint = await getSubscriptionEndpoint();
    try {
      await api('/api/auth/logout', { method: 'POST', body: { endpoint } });
    } catch {
      // The local session still closes in the interface.
    }
    onSignedOut();
  }, [onSignedOut, signingOut]);

  const rotateKey = useCallback(async () => {
    try {
      const res = await api<{ apiKey: string }>('/api/auth/api-key/rotate', { method: 'POST' });
      onApiKeyChange(res.apiKey);
      toast('New key created. The old key no longer works.', 'success');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSignedOut();
      throw error;
    }
  }, [onApiKeyChange, onSignedOut, toast]);

  const handleTest = useCallback(
    async (type: 'approval' | 'question' | 'finished') => {
      setTesting(true);
      testPendingRef.current = true;
      try {
        const item = await api<AgentNotification>('/api/test-notification', {
          method: 'POST',
          body: { type },
        });
        seenSseRef.current.add(item.id);
        setNotifications((previous) =>
          previous.some((entry) => entry.id === item.id) ? previous : [item, ...previous]
        );
        setPage('inbox');
        setTab(type === 'finished' ? 'updates' : 'needs');
        setNow(Date.now());
        window.scrollTo({ top: 0, behavior: 'smooth' });
        toast('Test request sent. This is how an agent request looks.', 'success');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onSignedOut();
          return;
        }
        toast(error instanceof Error ? error.message : 'Could not send the test request. Try again.', 'error');
      } finally {
        testPendingRef.current = false;
        setTesting(false);
      }
    },
    [onSignedOut, toast]
  );

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await api<void>(`/api/notifications/${id}`, { method: 'DELETE' });
        setNotifications((previous) => previous.filter((item) => item.id !== id));
        setSelectedId((previous) => (previous === id ? null : previous));
        toast('Notification removed.', 'info');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) onSignedOut();
        throw error;
      }
    },
    [onSignedOut, toast]
  );

  /* Start each new session at the top, even if the sign-in form was scrolled down. */
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const openAlerts = useCallback(() => setAlertsOpen(true), []);
  const closeAlerts = useCallback(() => setAlertsOpen(false), []);
  const closeDrawer = useCallback(() => setSelectedId(null), []);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        tab={tab}
        needsCount={needs.length}
        unreadUpdates={unreadUpdates}
        pushState={pushState}
        signingOut={signingOut}
        onTab={handleTab}
        onConnect={handleConnect}
        onAlerts={openAlerts}
        onSignOut={() => void handleSignOut()}
      />

      <main className="main">
        <div className="mobile-top">
          <Brand />
          <button
            type="button"
            className={`mobile-alert-btn ${pushState === 'on' ? 'is-on' : ''}`}
            onClick={openAlerts}
            aria-label={`Alerts: ${pushPillLabel(pushState)}`}
          >
            <BellRing size={19} />
            <span className={`mobile-alert-dot ${pushState === 'on' ? 'on' : ''}`} aria-hidden="true" />
          </button>
        </div>

        <div className="main-inner">
          {page === 'inbox' ? (
            <InboxView
              userName={userName}
              tab={tab}
              items={items}
              total={notifications.length}
              loading={loading}
              now={now}
              live={live}
              pushState={pushState}
              busy={busy}
              testing={testing}
              onOpen={openNotification}
              onDecide={(id, action, reply) => decide(id, action, reply)}
              onConnect={handleConnect}
              onQuickTest={() => void handleTest('approval')}
              onAlerts={openAlerts}
            />
          ) : (
            <ConnectPage
              apiKey={auth.apiKey ?? ''}
              origin={origin}
              notifications={notifications}
              onRotate={rotateKey}
              onTest={handleTest}
            />
          )}
        </div>
      </main>

      <MobileNav
        page={page}
        tab={tab}
        needsCount={needs.length}
        unreadUpdates={unreadUpdates}
        onTab={handleTab}
        onConnect={handleConnect}
      />

      {selected && (
        <DetailDrawer
          item={selected}
          busy={busy}
          onClose={closeDrawer}
          onDecide={(id, action, reply) => decide(id, action, reply)}
          onDelete={handleDelete}
        />
      )}

      <AlertsModal
        open={alertsOpen}
        pushState={pushState}
        origin={origin}
        canInstall={canInstall}
        onClose={closeAlerts}
        onEnable={() => void handleEnablePush()}
        onDisable={() => void handleDisablePush()}
        onInstall={() => void handleInstall()}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
