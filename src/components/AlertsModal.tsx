import { useEffect } from 'react';
import { BellOff, BellRing, LoaderCircle, ShieldCheck, Smartphone, X } from 'lucide-react';
import type { PushState } from '../types';

interface AlertsModalProps {
  open: boolean;
  pushState: PushState;
  origin: string;
  canInstall: boolean;
  onClose: () => void;
  onEnable: () => void;
  onDisable: () => void;
  onInstall: () => void;
}

export function AlertsModal({
  open,
  pushState,
  origin,
  canInstall,
  onClose,
  onEnable,
  onDisable,
  onInstall,
}: AlertsModalProps) {
  useEffect(() => {
    if (!open) return;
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
  }, [open, onClose]);

  if (!open) return null;

  const working = pushState === 'working';
  const enabled = pushState === 'on';
  const canAskAgain = pushState === 'off' || pushState === 'error';

  let title = 'Checking alerts…';
  let body = 'Relay is checking this device. One moment.';
  if (enabled) {
    title = 'Alerts are on for this device.';
    body = 'Relay will notify this device when an agent needs you or finishes work. Keep this device signed in to get them.';
  } else if (working) {
    title = 'Setting up alerts…';
    body = 'Allow notifications if your browser asks. This takes a moment.';
  } else if (pushState === 'denied') {
    title = 'Alerts are blocked in this browser.';
    body = "Open this site's notification settings in your browser, allow notifications, then reload this page.";
  } else if (pushState === 'unsupported') {
    title = 'This browser cannot get push alerts.';
    body = 'You will still see new requests here while this page is open. Try Chrome or Edge on a PC, or Chrome on Android.';
  } else if (pushState === 'error') {
    title = 'Alerts could not start.';
    body = 'Try again. If it still fails, check your connection and reload the page.';
  } else if (pushState === 'off') {
    title = 'Get alerts when you are away.';
    body = 'Relay can notify this device when an agent asks a question, needs approval or finishes work, even when this tab is closed.';
  }

  return (
    <div
      className="modal-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="alerts-title">
        <div className="modal-top">
          <span className={`modal-icon ${enabled ? 'is-on' : ''}`}>
            {enabled ? <BellRing size={24} /> : <BellOff size={24} />}
          </span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close alerts settings" autoFocus>
            <X size={20} />
          </button>
        </div>

        <h2 id="alerts-title">{title}</h2>
        <p className="modal-text">{body}</p>

        {(canAskAgain || enabled) && (
          <div className="modal-actions">
            {enabled ? (
              <button type="button" className="btn btn-ghost btn-full" onClick={onDisable} disabled={working}>
                <BellOff size={17} />
                Turn off alerts on this device
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-full" onClick={onEnable} disabled={working}>
                {working ? <LoaderCircle size={18} className="spin" /> : <BellRing size={18} />}
                {working ? 'Setting up…' : pushState === 'error' ? 'Try again' : 'Turn on alerts'}
              </button>
            )}
          </div>
        )}

        <div className="modal-how">
          <div className="modal-how-head">
            <Smartphone size={18} />
            <h3>Use Relay on your Android phone</h3>
          </div>
          <ol className="phone-steps">
            <li>
              <span>1</span>
              <p>
                Open <code>{origin}</code> in Chrome on your phone.
              </p>
            </li>
            <li>
              <span>2</span>
              <p>Sign in with the same passcode you use here.</p>
            </li>
            <li>
              <span>3</span>
              <p>
                Tap <strong>Turn on alerts</strong> there. Allow notifications when Chrome asks.
              </p>
            </li>
          </ol>
          {canInstall && (
            <button type="button" className="btn btn-soft btn-full" onClick={onInstall}>
              <Smartphone size={17} />
              Install Relay on this device
            </button>
          )}
          <p className="modal-small">
            <ShieldCheck size={13} />
            Alerts come from your Relay server to this device. Your passcode protects your inbox.
          </p>
        </div>
      </div>
    </div>
  );
}
