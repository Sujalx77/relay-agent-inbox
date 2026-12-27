import { Activity, CheckCheck, Inbox, Plug } from 'lucide-react';
import type { Page, Tab } from '../types';

interface MobileNavProps {
  page: Page;
  tab: Tab;
  needsCount: number;
  unreadUpdates: number;
  onTab: (tab: Tab) => void;
  onConnect: () => void;
}

export function MobileNav({ page, tab, needsCount, unreadUpdates, onTab, onConnect }: MobileNavProps) {
  const inboxActive = page === 'inbox';
  return (
    <nav className="bottom-nav" aria-label="Main">
      <button
        type="button"
        className={`bottom-link ${inboxActive && tab === 'needs' ? 'active' : ''}`}
        onClick={() => onTab('needs')}
      >
        <span className="bottom-icon">
          <Inbox size={20} />
          {needsCount > 0 && <span className="bottom-badge">{needsCount}</span>}
        </span>
        <span>Needs you</span>
      </button>
      <button
        type="button"
        className={`bottom-link ${inboxActive && tab === 'updates' ? 'active' : ''}`}
        onClick={() => onTab('updates')}
      >
        <span className="bottom-icon">
          <Activity size={20} />
          {unreadUpdates > 0 && <span className="bottom-dot" />}
        </span>
        <span>Updates</span>
      </button>
      <button
        type="button"
        className={`bottom-link ${inboxActive && tab === 'resolved' ? 'active' : ''}`}
        onClick={() => onTab('resolved')}
      >
        <span className="bottom-icon">
          <CheckCheck size={20} />
        </span>
        <span>Resolved</span>
      </button>
      <button type="button" className={`bottom-link ${page === 'connect' ? 'active' : ''}`} onClick={onConnect}>
        <span className="bottom-icon">
          <Plug size={20} />
        </span>
        <span>Connect</span>
      </button>
    </nav>
  );
}
