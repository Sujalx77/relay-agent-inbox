import { ArrowRight, Bell, BellRing, LoaderCircle, Plug, Zap } from 'lucide-react';
import type { AgentNotification, BusyState, DecisionAction, PushState, Tab } from '../types';
import { firstName, formatDayLabel, greeting } from '../lib/time';
import { pushPillLabel } from '../lib/pushText';
import { NotificationCard } from './NotificationCard';

interface InboxViewProps {
  userName: string;
  tab: Tab;
  items: AgentNotification[];
  total: number;
  loading: boolean;
  now: number;
  live: boolean;
  pushState: PushState;
  busy: BusyState | null;
  testing: boolean;
  onOpen: (item: AgentNotification) => void;
  onDecide: (id: string, action: DecisionAction, reply?: string) => Promise<unknown>;
  onConnect: () => void;
  onQuickTest: () => void;
  onAlerts: () => void;
}

const TAB_COPY: Record<Tab, { eyebrow: string; title: string; sub: string; emptyTitle: string; emptyBody: string }> = {
  needs: {
    eyebrow: 'Needs you',
    title: 'Your agents are waiting.',
    sub: 'Review what each agent wants to do. Allow or deny in one tap.',
    emptyTitle: 'All quiet. For now.',
    emptyBody: 'When an agent needs a decision, it will land here.',
  },
  updates: {
    eyebrow: 'Updates',
    title: 'What your agents have been up to.',
    sub: 'Finished work, progress notes and errors. New updates stay marked until you read them.',
    emptyTitle: 'No updates yet.',
    emptyBody: 'When an agent finishes a task or sends a progress note, you will see it here.',
  },
  resolved: {
    eyebrow: 'Resolved',
    title: 'Decisions you have made.',
    sub: 'A clear record of what you allowed, denied and answered.',
    emptyTitle: 'No decisions yet.',
    emptyBody: 'Approvals, denials and answers will collect here for your records.',
  },
};

function QuietIllustration() {
  return (
    <div className="empty-art" aria-hidden="true">
      <span className="empty-orbit orbit-one" />
      <span className="empty-orbit orbit-two" />
      <span className="empty-bell">
        <Bell size={36} strokeWidth={1.5} />
      </span>
      <span className="empty-spark spark-one" />
      <span className="empty-spark spark-two" />
    </div>
  );
}

export function InboxView({
  userName,
  tab,
  items,
  total,
  loading,
  now,
  live,
  pushState,
  busy,
  testing,
  onOpen,
  onDecide,
  onConnect,
  onQuickTest,
  onAlerts,
}: InboxViewProps) {
  const copy = TAB_COPY[tab];
  const isFirstRunEmpty = tab === 'needs' && total === 0;
  const emptyTitle = tab === 'needs' && total > 0 ? 'Nothing needs you.' : copy.emptyTitle;
  const emptyBody = tab === 'needs' && total > 0 ? 'You are all caught up here. New requests will appear the moment an agent asks.' : copy.emptyBody;

  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">{formatDayLabel(now)}</p>
          <h1>
            {greeting(now)}, {firstName(userName)}.
          </h1>
        </div>
        <div className="topbar-tools">
          <button
            type="button"
            className={`alerts-pill push-${pushState}`}
            onClick={onAlerts}
            aria-label={`Alerts: ${pushPillLabel(pushState)}`}
          >
            <span className="alerts-pill-icon">
              <BellRing size={17} />
            </span>
            <span className="alerts-pill-text">
              <span className="alerts-pill-kicker">Alerts</span>
              <span className="alerts-pill-value">{pushPillLabel(pushState)}</span>
            </span>
            <span className={`alerts-pill-dot ${pushState === 'on' ? 'on' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </header>

      <section className="section-head" aria-labelledby="inbox-heading">
        <div>
          <p className="eyebrow eyebrow-accent">{copy.eyebrow}</p>
          <h2 id="inbox-heading">{copy.title}</h2>
          <p className="section-sub">{copy.sub}</p>
        </div>
        <span className={`live-pill ${live ? 'is-live' : ''}`} title={live ? 'Connected in real time' : 'Trying to reconnect'}>
          <span className="live-dot" />
          {live ? 'Live' : 'Reconnecting'}
        </span>
      </section>

      {loading ? (
        <div className="note-list" aria-label="Loading notifications" aria-busy="true">
          {[0, 1, 2].map((key) => (
            <div className="note-skeleton" key={key}>
              <span className="skeleton skeleton-chip" />
              <span className="skeleton skeleton-title" />
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-line short" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <QuietIllustration />
          <h3>{emptyTitle}</h3>
          <p>{emptyBody}</p>
          {tab === 'needs' && (
            <div className="empty-actions">
              {isFirstRunEmpty && (
                <button type="button" className="btn btn-primary" onClick={onConnect}>
                  <Plug size={17} />
                  Connect an agent
                </button>
              )}
              <button
                type="button"
                className="btn btn-soft"
                onClick={onQuickTest}
                disabled={testing}
              >
                {testing ? <LoaderCircle size={17} className="spin" /> : <Zap size={17} />}
                {testing ? 'Sending…' : 'Send a test request'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="note-list">
            {items.map((item) => (
              <NotificationCard
                key={item.id}
                item={item}
                now={now}
                busy={busy}
                onOpen={onOpen}
                onDecide={onDecide}
              />
            ))}
          </div>
          <div className="list-foot">
            <span>Agents send requests with a simple API.</span>
            <button type="button" className="text-link" onClick={onConnect}>
              Connect an agent <ArrowRight size={15} />
            </button>
          </div>
        </>
      )}
    </>
  );
}
