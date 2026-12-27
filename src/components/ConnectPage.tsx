import { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Link2,
  ListChecks,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import { copyText } from '../lib/copy';
import { timeAgo } from '../lib/time';
import type { AgentNotification, NotificationType } from '../types';

interface ConnectPageProps {
  apiKey: string;
  origin: string;
  notifications: AgentNotification[];
  onRotate: () => Promise<void>;
  onTest: (type: 'approval' | 'question' | 'finished') => Promise<void>;
}

interface ConnectedAgent {
  name: string;
  lastSentAt: number;
  count: number;
}

function listConnectedAgents(notifications: AgentNotification[]): ConnectedAgent[] {
  const byName = new Map<string, ConnectedAgent>();
  for (const item of notifications) {
    const name = item.source.trim();
    // Sample requests come from the test buttons, not from an agent.
    if (!name || name === 'Relay demo') continue;
    const found = byName.get(name);
    if (found) {
      found.count += 1;
      if (item.createdAt > found.lastSentAt) found.lastSentAt = item.createdAt;
    } else {
      byName.set(name, { name, lastSentAt: item.createdAt, count: 1 });
    }
  }
  return [...byName.values()].sort((a, b) => b.lastSentAt - a.lastSentAt);
}

const TYPE_ROWS: { type: NotificationType; label: string; text: string }[] = [
  { type: 'approval', label: 'approval', text: 'Asks you to allow or deny an action.' },
  { type: 'question', label: 'question', text: 'Needs an answer from you before work can go on.' },
  { type: 'finished', label: 'finished', text: 'Says a task is complete.' },
  { type: 'info', label: 'info', text: 'Sends a progress note or general update.' },
  { type: 'error', label: 'error', text: 'Tells you something failed and may need a look.' },
];

const TEST_OPTIONS = [
  {
    type: 'approval' as const,
    title: 'Approval request',
    text: 'Allow or deny an action',
    Icon: ShieldCheck,
    tone: 'approval',
  },
  {
    type: 'question' as const,
    title: 'Question',
    text: 'Answer before work goes on',
    Icon: MessageCircle,
    tone: 'question',
  },
  {
    type: 'finished' as const,
    title: 'Finished work',
    text: 'A task is complete',
    Icon: CheckCircle2,
    tone: 'finished',
  },
];

function typeIcon(type: NotificationType) {
  if (type === 'approval') return ShieldCheck;
  if (type === 'question') return MessageCircle;
  if (type === 'finished') return CheckCircle2;
  if (type === 'error') return AlertTriangle;
  return Info;
}

export function ConnectPage({ apiKey, origin, notifications, onRotate, onTest }: ConnectPageProps) {
  const connectedAgents = listConnectedAgents(notifications);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [rotateConfirm, setRotateConfirm] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [sending, setSending] = useState<'approval' | 'question' | 'finished' | null>(null);

  const keyForCode = apiKey || 'YOUR_AGENT_KEY';
  const maskedKey = '•'.repeat(Math.min(30, apiKey.length || 30));
  const agentLink = apiKey ? `${origin}/agent/${apiKey}.txt` : '';
  const maskedAgentLink = apiKey
    ? `${origin}/agent/agt_…${apiKey.slice(-4)}.txt`
    : 'Agent link will be ready after setup';

  const createSnippet = `curl -sS -X POST '${origin}/api/notifications' \\
  -H 'Authorization: Bearer ${keyForCode}' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "type": "approval",
    "source": "coding-agent",
    "title": "Run the database migration?",
    "body": "This adds a last_seen column to the users table.",
    "details": "ALTER TABLE users ADD COLUMN last_seen TEXT;",
    "risk": "medium"
  }'`;

  const waitSnippet = `# Use the id from the response. This waits up to 25 seconds.
curl -sS '${origin}/api/notifications/<id>?wait=25' \\
  -H 'Authorization: Bearer ${keyForCode}'`;

  const replySnippet = `{
  "id": "ntf_...",
  "status": "approved",
  "reply": "Go ahead, but keep a backup."
}`;

  async function handleCopy(id: string, text: string) {
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(id);
    window.setTimeout(() => {
      setCopied((current) => (current === id ? null : current));
    }, 1800);
  }

  async function handleRotate() {
    setRotating(true);
    setKeyError(null);
    try {
      await onRotate();
      setRotateConfirm(false);
      setRevealed(false);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Could not create a new key. Try again.');
    } finally {
      setRotating(false);
    }
  }

  async function handleTest(type: 'approval' | 'question' | 'finished') {
    if (sending) return;
    setSending(type);
    try {
      await onTest(type);
    } finally {
      setSending(null);
    }
  }

  function copyLabel(id: string, idle: string) {
    return copied === id ? (
      <>
        <Check size={15} /> Copied
      </>
    ) : (
      <>
        <Copy size={15} /> {idle}
      </>
    );
  }

  return (
    <>
      <header className="connect-head">
        <div>
          <p className="eyebrow eyebrow-accent">Connect an agent</p>
          <h1>Give your agent a way to reach you.</h1>
          <p className="connect-sub">
            One HTTP call sends a question, approval request or finished-work note to every device you use.
          </p>
        </div>
        <div className="connect-badge">
          <span className="live-dot" />
          Agent API
        </div>
      </header>

      <div className="connect-grid">
        <section className="panel agent-link-panel">
          <div className="panel-head">
            <span className="panel-icon panel-icon-accent">
              <Link2 size={18} />
            </span>
            <div>
              <h2>Agent link</h2>
              <p>
                Give this link to an agent. It opens the full setup guide with your agent key already inside. Nothing
                to paste.
              </p>
            </div>
          </div>

          <div className="agent-link-pill">
            <Link2 size={16} className="agent-link-glyph" aria-hidden="true" />
            <code>{maskedAgentLink}</code>
            <span className="agent-link-tag">
              <KeyRound size={12} />
              key inside
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleCopy('agent-link', agentLink)}
              disabled={!agentLink}
            >
              {copyLabel('agent-link', 'Copy link')}
            </button>
          </div>

          <div className="agent-link-foot">
            {agentLink ? (
              <a className="text-link" href={agentLink} target="_blank" rel="noreferrer">
                <ExternalLink size={14} />
                Preview the agent guide
              </a>
            ) : (
              <span>No agent key yet.</span>
            )}
            <span>Rotating your key makes the old link stop working.</span>
          </div>

          <p className="panel-note">
            <LockIcon />
            This link contains your agent key. Anyone with it can send and read Relay requests. Keep it private.
          </p>
        </section>

        <section className="panel key-panel">
          <div className="panel-head">
            <span className="panel-icon">
              <KeyRound size={18} />
            </span>
            <div>
              <h2>Your agent key</h2>
              <p>Your agent sends this key with each request. Keep it private.</p>
            </div>
          </div>

          <div className={`key-field ${revealed ? 'is-revealed' : ''}`}>
            <code>{revealed ? apiKey || 'No key yet' : maskedKey}</code>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setRevealed((value) => !value)}
              aria-label={revealed ? 'Hide agent key' : 'Show agent key'}
            >
              {revealed ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => void handleCopy('key', apiKey)}
              disabled={!apiKey}
            >
              {copyLabel('key', 'Copy')}
            </button>
          </div>

          <p className="panel-note">
            <LockIcon />
            Keep this key on your agent&apos;s server. Do not put it in a public web page or a shared repo.
          </p>

          {keyError && (
            <div className="form-error" role="alert">
              <AlertTriangle size={17} />
              <span>{keyError}</span>
            </div>
          )}

          {rotateConfirm ? (
            <div className="rotate-confirm">
              <p>Agents with the old key will stop working.</p>
              <div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setRotateConfirm(false)}
                  disabled={rotating}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void handleRotate()}
                  disabled={rotating}
                >
                  {rotating ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
                  Create new key
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="text-link rotate-link" onClick={() => setRotateConfirm(true)}>
              <RefreshCw size={14} />
              Rotate key
            </button>
          )}
        </section>

        <section className="panel test-panel">
          <div className="panel-head">
            <span className="panel-icon panel-icon-accent">
              <Zap size={18} />
            </span>
            <div>
              <h2>See it in action</h2>
              <p>Send a sample request to your inbox. It works like a real agent request.</p>
            </div>
          </div>

          <div className="test-list">
            {TEST_OPTIONS.map(({ type, title, text, Icon, tone }) => (
              <button
                key={type}
                type="button"
                className={`test-option tone-${tone}`}
                onClick={() => void handleTest(type)}
                disabled={sending !== null}
              >
                <span className={`test-option-icon tone-${tone}`}>
                  {sending === type ? <LoaderCircle size={18} className="spin" /> : <Icon size={18} />}
                </span>
                <span className="test-option-copy">
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        </section>

        <section className="panel code-panel">
          <div className="code-head">
            <div className="panel-head">
              <span className="panel-icon">
                <Terminal size={18} />
              </span>
              <div>
                <h2>Send a notification</h2>
                <p>
                  <code className="endpoint-chip">POST /api/notifications</code>
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm copy-btn"
              onClick={() => void handleCopy('create', createSnippet)}
              aria-label="Copy send example"
            >
              {copyLabel('create', 'Copy')}
            </button>
          </div>
          <pre className="code-block" tabIndex={0}>
            <code>{createSnippet}</code>
          </pre>
          <p className="code-foot">
            Add <code>details</code> to show the full context in the review panel. Use <code>risk</code> as{' '}
            <code>low</code>, <code>medium</code> or <code>high</code> for approvals.
          </p>
        </section>

        <section className="panel code-panel">
          <div className="code-head">
            <div className="panel-head">
              <span className="panel-icon">
                <LoaderCircle size={18} />
              </span>
              <div>
                <h2>Wait for the decision</h2>
                <p>
                  <code className="endpoint-chip">GET /api/notifications/:id?wait=25</code>
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm copy-btn"
              onClick={() => void handleCopy('wait', waitSnippet)}
              aria-label="Copy wait example"
            >
              {copyLabel('wait', 'Copy')}
            </button>
          </div>
          <pre className="code-block" tabIndex={0}>
            <code>{waitSnippet}</code>
          </pre>
          <p className="code-foot">
            The call returns as soon as you decide, or after 25 seconds if nobody has. Call it again to keep waiting.
          </p>
          <pre className="code-block code-block-small" tabIndex={0}>
            <code>{replySnippet}</code>
          </pre>
        </section>

        <section className="panel agents-panel">
          <div className="panel-head">
            <span className="panel-icon panel-icon-accent">
              <Bot size={18} />
            </span>
            <div>
              <h2>Connected agents</h2>
              <p>Each agent that sent a message to Relay, with the time of its last message.</p>
            </div>
          </div>

          {connectedAgents.length === 0 ? (
            <p className="agents-empty">
              No agents yet. Give your agent link to an agent. When it sends its first message, its name shows here.
            </p>
          ) : (
            <ul className="agent-list">
              {connectedAgents.map((agent) => (
                <li className="agent-row" key={agent.name}>
                  <span className="agent-avatar" aria-hidden="true">
                    <Bot size={17} />
                  </span>
                  <span className="agent-copy">
                    <strong>{agent.name}</strong>
                    <small>
                      {agent.count === 1 ? '1 message' : `${agent.count} messages`}
                    </small>
                  </span>
                  <span className="agent-time" title="Time of the last message">
                    Last message {timeAgo(agent.lastSentAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="panel-note">
            <Info size={14} />
            An agent picks this name in the <code>source</code> field of its message. This list shows who has sent
            recently. It does not show if an agent is online now.
          </p>
        </section>

        <section className="panel types-panel">
          <div className="panel-head">
            <span className="panel-icon">
              <ListChecks size={18} />
            </span>
            <div>
              <h2>Five request types</h2>
              <p>Pick the type that fits what your agent needs. Each one lands in the right part of your inbox.</p>
            </div>
          </div>

          <div className="type-ref-grid">
            {TYPE_ROWS.map((row) => {
              const Icon = typeIcon(row.type);
              return (
                <div className={`type-ref tone-${row.type}`} key={row.type}>
                  <span className={`type-chip tone-${row.type}`}>
                    <Icon size={14} />
                    {row.label}
                  </span>
                  <p>{row.text}</p>
                </div>
              );
            })}
          </div>

          <p className="panel-note types-note">
            <ShieldCheck size={14} />
            High-impact approval requests never get one-tap buttons in push alerts. Relay asks you to open the full
            request and read it first.
          </p>
        </section>
      </div>
    </>
  );
}

function LockIcon() {
  return <KeyRound size={13} />;
}
