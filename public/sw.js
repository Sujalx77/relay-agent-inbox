const CACHE = 'relay-shell-v3';
const SHELL = ['/', '/manifest.json', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => (await caches.match('/')) || Response.error())
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Relay', body: event.data ? event.data.text() : 'You have a new update.' };
  }
  const urgent = data.type === 'approval' || data.type === 'question';
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || `relay-${data.id || Date.now()}`,
    renotify: true,
    requireInteraction: urgent,
    vibrate: urgent ? [180, 80, 180] : [100],
    actions: Array.isArray(data.actions) ? data.actions : [],
    data: { id: data.id, type: data.type, url: data.url || (data.id ? `/?open=${data.id}` : '/') },
  };
  event.waitUntil(self.registration.showNotification(data.title || 'Relay', options));
});

function pushKeyToBytes(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/* Chrome can replace a push subscription. Register the new one so alerts keep working in the background. */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keyRes = await fetch('/api/push/key', { credentials: 'include' });
        if (!keyRes.ok) return;
        const { publicKey } = await keyRes.json();
        const subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: pushKeyToBytes(publicKey),
        });
        await fetch('/api/push/subscribe', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
      } catch {
        // The next app open will sync the subscription again.
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  const action = event.action;
  event.notification.close();

  if ((action === 'approve' || action === 'deny') && data.id) {
    event.waitUntil(handleQuickDecision(data.id, action));
    return;
  }
  event.waitUntil(openApp(data.url || (data.id ? `/?open=${data.id}` : '/')));
});

async function handleQuickDecision(id, action) {
  try {
    const res = await fetch(`/api/notifications/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) throw new Error('Could not save the decision');
    await self.registration.showNotification(action === 'approve' ? 'Approved' : 'Denied', {
      body: action === 'approve' ? 'Your agent can continue now.' : 'Your agent was told to stop.',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: `relay-result-${id}`,
      data: { id, url: `/?open=${id}` },
    });
  } catch {
    await openApp(`/?open=${id}`);
  }
}

async function openApp(url) {
  const target = new URL(url, self.location.origin).href;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).origin !== self.location.origin) continue;
    try {
      await client.focus();
      if (typeof client.navigate === 'function') await client.navigate(target);
      return;
    } catch {
      // Try another window or open a new one below.
    }
  }
  if (self.clients.openWindow) await self.clients.openWindow(target);
}
