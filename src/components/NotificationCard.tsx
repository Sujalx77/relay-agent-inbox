import type { KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleX,
  LoaderCircle,
  MessageCircle,
  X,
} from 'lucide-react';
import type { AgentNotification, BusyState, DecisionAction } from '../types';
import { TYPE_META, RISK_META, isOpen, isUpdate, STATUS_LABEL } from '../lib/notificationMeta';
import { formatFull, timeAgo } from '../lib/time';

interface NotificationCardProps {
  item: AgentNotification;
  now: number;
  busy: BusyState | null;
  onOpen: (item: AgentNotification) => void;
  onDecide: (id: string, action: DecisionAction, reply?: string) => Promise<unknown>;
}

export function NotificationCard({ item, now, busy, onOpen, onDecide }: NotificationCardProps) {
  const meta = TYPE_META[item.type];
  const Icon = meta.Icon;
  const open = isOpen(item.type, item.status);
  const update = isUpdate(item.type);
  const resolved = item.status === 'approved' || item.status === 'denied' || item.status === 'answered';
  const isBusy = busy?.id === item.id;
  const busyAction = isBusy ? busy?.action : null;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(item);
    }
  }

  return (
    <article
      className={`note-card tone-${meta.tone} status-${item.status} ${open ? 'is-open' : ''} ${
        update && item.status === 'unread' ? 'is-unread' : ''
      } ${isBusy ? 'is-busy' : ''}`}
    >
      <div
        className="note-main"
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item)}
        onKeyDown={handleKeyDown}
        aria-label={`Open ${meta.label.toLowerCase()}: ${item.title}`}
      >
        <div className="note-meta">
          <div className="note-meta-left">
            <span className={`type-chip tone-${meta.tone}`}>
              <Icon size={14} />
              {meta.label}
            </span>
            {update && item.status === 'unread' && <span className="unread-dot" aria-label="Unread" />}
            <span className="note-source">{item.source}</span>
            <span className="meta-sep" aria-hidden="true">
              ·
            </span>
            <time dateTime={new Date(item.createdAt).toISOString()} title={formatFull(item.createdAt)}>
              {timeAgo(item.createdAt, now)}
            </time>
          </div>
          {item.type === 'approval' && item.risk && (
            <span className={`risk-chip risk-${item.risk}`}>
              {item.risk === 'high' && <AlertTriangle size={12} />}
              {RISK_META[item.risk].label}
            </span>
          )}
        </div>

        <h3>{item.title}</h3>
        {item.body && <p className="note-body">{item.body}</p>}
        {item.details && (
          <span className="detail-hint">
            <span className="detail-hint-line" />
            Details inside
          </span>
        )}
      </div>

      <div className="note-foot">
        {item.type === 'approval' && open && (
          <>
            <span className="foot-wait">
              <span className="pulse-dot" />
              Waiting for you
            </span>
            {item.risk === 'high' ? (
              <div className="card-actions">
                <button type="button" className="btn btn-dark btn-sm" onClick={() => onOpen(item)}>
                  Review carefully
                  <ChevronRight size={15} />
                </button>
              </div>
            ) : (
              <div className="card-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={isBusy}
                  onClick={() => void onDecide(item.id, 'deny').catch(() => undefined)}
                >
                  {busyAction === 'deny' ? <LoaderCircle size={15} className="spin" /> : <X size={15} />}
                  Deny
                </button>
                <button
                  type="button"
                  className="btn btn-approve btn-sm"
                  disabled={isBusy}
                  onClick={() => void onDecide(item.id, 'approve').catch(() => undefined)}
                >
                  {busyAction === 'approve' ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
                  Allow
                </button>
              </div>
            )}
          </>
        )}

        {item.type === 'question' && open && (
          <>
            <span className="foot-wait">
              <span className="pulse-dot" />
              Waiting for your answer
            </span>
            <div className="card-actions">
              <button type="button" className="btn btn-answer btn-sm" onClick={() => onOpen(item)}>
                Answer
                <ChevronRight size={15} />
              </button>
            </div>
          </>
        )}

        {resolved && (
          <>
            <span className={`outcome outcome-${item.status}`}>
              {item.status === 'approved' && <CheckCircle2 size={15} />}
              {item.status === 'denied' && <CircleX size={15} />}
              {item.status === 'answered' && <MessageCircle size={15} />}
              {STATUS_LABEL[item.status]}
            </span>
            <button type="button" className="text-link" onClick={() => onOpen(item)}>
              View details
              <ChevronRight size={15} />
            </button>
          </>
        )}

        {update && (
          <>
            {item.status === 'unread' ? (
              <span className="foot-new">
                <span className="unread-dot" />
                New update
              </span>
            ) : (
              <span className="foot-read">Read</span>
            )}
            <button type="button" className="text-link" onClick={() => onOpen(item)}>
              {item.status === 'unread' ? 'Read update' : 'View details'}
              <ChevronRight size={15} />
            </button>
          </>
        )}
      </div>
    </article>
  );
}
