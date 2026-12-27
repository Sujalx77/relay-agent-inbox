import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CircleX,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { AgentNotification, BusyState, DecisionAction } from '../types';
import { TYPE_META, RISK_META, isUpdate, STATUS_LABEL } from '../lib/notificationMeta';
import { formatFull } from '../lib/time';

interface DetailDrawerProps {
  item: AgentNotification;
  busy: BusyState | null;
  onClose: () => void;
  onDecide: (id: string, action: DecisionAction, reply?: string) => Promise<unknown>;
  onDelete: (id: string) => Promise<void>;
}

const OUTCOME_COPY = {
  approved: 'You allowed this action. The agent can continue.',
  denied: 'You stopped this action. The agent was told no.',
  answered: 'Your answer was sent to the agent.',
} as const;

export function DetailDrawer({ item, busy, onClose, onDecide, onDelete }: DetailDrawerProps) {
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const meta = TYPE_META[item.type];
  const Icon = meta.Icon;
  const approvalOpen = item.type === 'approval' && item.status === 'open';
  const questionOpen = item.type === 'question' && item.status === 'open';
  const update = isUpdate(item.type);
  const resolvedStatus =
    item.status === 'approved' || item.status === 'denied' || item.status === 'answered' ? item.status : null;
  const isBusy = busy?.id === item.id;
  const busyAction = isBusy ? busy?.action : null;

  useEffect(() => {
    setNote('');
    setAnswer('');
    setError(null);
    setConfirmDelete(false);
    setDeleting(false);
  }, [item.id]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  async function handleDecision(action: 'approve' | 'deny') {
    setError(null);
    try {
      await onDecide(item.id, action, note.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that decision. Try again.');
    }
  }

  async function handleAnswer() {
    if (!answer.trim()) {
      setError('Write an answer before you send it.');
      return;
    }
    setError(null);
    try {
      await onDecide(item.id, 'answer', answer.trim());
      setAnswer('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send that answer. Try again.');
    }
  }

  async function handleReadToggle() {
    setError(null);
    try {
      await onDecide(item.id, item.status === 'unread' ? 'read' : 'unread');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this item. Try again.');
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await onDelete(item.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove this item. Try again.');
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div
      className="drawer-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div className="drawer-top">
          <div className="drawer-meta">
            <span className={`type-chip tone-${meta.tone}`}>
              <Icon size={14} />
              {meta.label}
            </span>
            <span className="drawer-source">{item.source}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close details" autoFocus>
            <X size={20} />
          </button>
        </div>

        <div className="drawer-body">
          <p className="drawer-time">{formatFull(item.createdAt)}</p>
          <h2 id="drawer-title">{item.title}</h2>
          {item.body && <p className="drawer-text">{item.body}</p>}

          {item.type === 'approval' && item.risk && (
            <div className={`risk-box risk-box-${item.risk}`}>
              <span className="risk-box-icon">
                <AlertCircle size={18} />
              </span>
              <div>
                <strong>{RISK_META[item.risk].label}</strong>
                <p>{RISK_META[item.risk].help}</p>
              </div>
            </div>
          )}

          {item.details && (
            <section className="detail-section">
              <h3>{meta.detailsLabel}</h3>
              <div className="detail-box">
                <pre>{item.details}</pre>
              </div>
            </section>
          )}

          {approvalOpen && (
            <section className="decision-section" aria-label="Your decision">
              <div className="field">
                <label htmlFor="decision-note">
                  Note for your agent <span className="label-soft">optional</span>
                </label>
                <textarea
                  id="decision-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="e.g. Go ahead, but keep a backup."
                  rows={3}
                  maxLength={1200}
                />
              </div>

              {error && (
                <div className="form-error" role="alert">
                  <AlertCircle size={17} />
                  <span>{error}</span>
                </div>
              )}

              <div className="decision-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-lg"
                  disabled={isBusy}
                  onClick={() => void handleDecision('deny')}
                >
                  {busyAction === 'deny' ? <LoaderCircle size={18} className="spin" /> : <X size={18} />}
                  Deny
                </button>
                <button
                  type="button"
                  className="btn btn-approve btn-lg"
                  disabled={isBusy}
                  onClick={() => void handleDecision('approve')}
                >
                  {busyAction === 'approve' ? <LoaderCircle size={18} className="spin" /> : <Check size={18} />}
                  Approve<span className="approve-extra"> &amp; continue</span>
                </button>
              </div>
              <p className="decision-hint">
                <Lock size={13} />
                Your decision is saved and sent to {item.source}.
              </p>
            </section>
          )}

          {questionOpen && (
            <section className="decision-section" aria-label="Your answer">
              <div className="field">
                <label htmlFor="decision-answer">Your answer</label>
                <textarea
                  id="decision-answer"
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  placeholder="Write a clear answer for your agent."
                  rows={4}
                  maxLength={3000}
                />
              </div>

              {error && (
                <div className="form-error" role="alert">
                  <AlertCircle size={17} />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-answer btn-lg btn-full"
                disabled={isBusy}
                onClick={() => void handleAnswer()}
              >
                {busyAction === 'answer' ? <LoaderCircle size={18} className="spin" /> : <Send size={18} />}
                {busyAction === 'answer' ? 'Sending…' : 'Send answer'}
              </button>
              <p className="decision-hint">
                <Lock size={13} />
                Your answer goes back to {item.source}.
              </p>
            </section>
          )}

          {resolvedStatus && (
            <section className={`outcome-panel outcome-panel-${resolvedStatus}`}>
              <span className="outcome-panel-icon">
                {resolvedStatus === 'approved' && <CheckCircle2 size={24} />}
                {resolvedStatus === 'denied' && <CircleX size={24} />}
                {resolvedStatus === 'answered' && <MessageCircle size={24} />}
              </span>
              <div className="outcome-panel-copy">
                <p className="outcome-panel-kicker">Your decision</p>
                <h3>{STATUS_LABEL[resolvedStatus]}</h3>
                <p>{OUTCOME_COPY[resolvedStatus]}</p>
                {item.reply && <blockquote>“{item.reply}”</blockquote>}
                {item.decidedAt && <p className="outcome-panel-time">{formatFull(item.decidedAt)}</p>}
              </div>
            </section>
          )}

          {!approvalOpen && !questionOpen && error && (
            <div className="form-error" role="alert">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          <div className="drawer-meta-foot">
            <div>
              <span>Request ID</span>
              <code>{item.id}</code>
            </div>
            <div>
              <span>From</span>
              <strong>{item.source}</strong>
            </div>
          </div>
        </div>

        <div className="drawer-foot">
          {update ? (
            <button type="button" className="btn btn-ghost" disabled={isBusy} onClick={() => void handleReadToggle()}>
              {busyAction === 'read' || busyAction === 'unread' ? (
                <LoaderCircle size={16} className="spin" />
              ) : item.status === 'unread' ? (
                <Eye size={16} />
              ) : (
                <EyeOff size={16} />
              )}
              {item.status === 'unread' ? 'Mark as read' : 'Mark as unread'}
            </button>
          ) : (
            <span className="drawer-foot-note">
              {approvalOpen || questionOpen ? 'Waiting for your decision' : 'Saved in your history'}
            </span>
          )}

          {!approvalOpen && !questionOpen && (
            <div className="drawer-delete">
              {confirmDelete ? (
                <>
                  <span className="delete-question">Remove it?</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handleDelete()}
                    disabled={deleting}
                  >
                    {deleting ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />}
                    Remove
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={16} />
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
