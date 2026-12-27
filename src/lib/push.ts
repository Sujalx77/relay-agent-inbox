import type { PushState } from '../types';
import { api } from './api';

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  return navigator.serviceWorker.register('/sw.js');
}

async function getReadyRegistration(): Promise<ServiceWorkerRegistration> {
  await getRegistration();
  return navigator.serviceWorker.ready;
}

function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function readPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  try {
    const registration = await getRegistration();
    const permission = Notification.permission;
    if (permission === 'denied') return 'denied';
    if (!registration) return 'off';
    const subscription = await registration.pushManager.getSubscription();
    return subscription && permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'off';

  const registration = await getReadyRegistration();
  const { publicKey } = await api<{ publicKey: string }>('/api/push/key');
  let subscription = await registration.pushManager.getSubscription();

  if (subscription && !subscriptionMatchesKey(subscription, publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  try {
    await api('/api/push/subscribe', {
      method: 'POST',
      body: { subscription: subscription.toJSON() },
    });
  } catch (error) {
    await subscription.unsubscribe().catch(() => undefined);
    throw error;
  }
  return 'on';
}

function subscriptionMatchesKey(subscription: PushSubscription, publicKey: string): boolean {
  const currentKey = subscription.options.applicationServerKey;
  if (!currentKey) return false;
  const currentBytes = new Uint8Array(currentKey);
  const wantedBytes = urlBase64ToUint8Array(publicKey);
  return currentBytes.length === wantedBytes.length && currentBytes.every((byte, index) => byte === wantedBytes[index]);
}

export async function disablePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const registration = await getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api('/api/push/unsubscribe', {
      method: 'POST',
      body: { endpoint: subscription.endpoint },
    }).catch(() => undefined);
    await subscription.unsubscribe().catch(() => undefined);
  }
  return readPushState();
}

export async function getSubscriptionEndpoint(): Promise<string | null> {
  if (!pushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    return subscription?.endpoint ?? null;
  } catch {
    return null;
  }
}

/**
 * Re-registers an existing browser subscription with the server.
 * Returns false when the browser subscription was made with a different server key
 * (for example after the server data was reset), so the UI can show alerts as off.
 */
export async function syncExistingSubscription(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const registration = await getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return false;
    const { publicKey } = await api<{ publicKey: string }>('/api/push/key');
    if (!subscriptionMatchesKey(subscription, publicKey)) {
      await subscription.unsubscribe().catch(() => undefined);
      return false;
    }
    await api('/api/push/subscribe', {
      method: 'POST',
      body: { subscription: subscription.toJSON() },
    });
    return true;
  } catch {
    // Keep the current UI state. The user can turn alerts off and on again.
    return true;
  }
}
