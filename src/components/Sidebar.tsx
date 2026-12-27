import { Activity, BellRing, CheckCheck, Inbox, LogOut, Plug } from 'lucide-react';
import type { Page, PushState, Tab } from '../types';
import { Brand } from './Brand';
import { pushSideLabel } from '../lib/pushText';

interface SidebarProps {
  page: Page;
  tab: Tab;
  needsCount: number;
  unreadUpdates: number;
  pushState: PushState;
  signingOut: boolean;
  onTab: (tab: Tab) => void;
  onConnect: () => void;
  onAlerts: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  page,
  tab,
  needsCount,
  unreadUpdates,
  pushState,
  signingOut,
  onTab,
  onConnect,
  onAlerts,
  onSignOut,
}: SidebarProps) {
  const inboxActive = page === 'inbox';
  return (
    <aside className="sidebar">
      <div className="side-top">
        <Brand className="side-brand" />
        <p className="side-tagline">Agent inbox</p>
      </div>

      <nav className="side-nav" aria-label="Main">
        <p className="side-label">Workspace</p>
        <button
          type="button"
          className={`side-link ${inboxActive && tab === 'needs' ? 'active' : ''}`}
          onClick={() => onTab('needs')}
        >
          <Inbox size={18} />
          <span>Needs you</span>
          {needsCount > 0 && <span className="nav-count">{needsCount}</span>}
        </button>
        <button
          type="button"
          className={`side-link ${inboxActive && tab === 'updates' ? 'active' : ''}`}
          onClick={() => onTab('updates')}
        >
          <Activity size={18} />
          <span>Updates</span>
          {unreadUpdates > 0 && <span className="nav-count nav-count-soft">{unreadUpdates}</span>}
        </button>
        <button
          type="button"
          className={`side-link ${inboxActive && tab === 'resolved' ? 'active' : ''}`}
          onClick={() => onTab('resolved')}
        >
          <CheckCheck size={18} />
          <span>Resolved</span>
        </button>

        <p className="side-label side-label-gap">Set up</p>
        <button type="button" className={`side-link ${page === 'connect' ? 'active' : ''}`} onClick={onConnect}>
          <Plug size={18} />
          <span>Connect an agent</span>
        </button>
      </nav>

      <div className="side-bottom">
        <button type="button" className={`device-card ${pushState === 'on' ? 'is-on' : ''}`} onClick={onAlerts}>
          <span className="device-icon">
            <BellRing size={18} />
          </span>
          <span className="device-copy">
            <span className="device-title">Push alerts</span>
            <span className="device-state">{pushSideLabel(pushState)}</span>
          </span>
          <span className={`device-dot ${pushState === 'on' ? 'on' : ''}`} aria-hidden="true" />
        </button>

        <button type="button" className="signout-btn" onClick={onSignOut} disabled={signingOut}>
          <LogOut size={16} />
          <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
        </button>
      </div>
    </aside>
  );
}
