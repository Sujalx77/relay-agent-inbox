import express from 'express';
import Database from 'better-sqlite3';
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.RELAY_DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const COOKIE_NAME = 'relay_session';
// Optional. When set, first-time setup needs this key. It lives in the host
// environment, so it survives a database reset on hosts without a disk.
const SETUP_KEY = (process.env.RELAY_SETUP_KEY || '').trim();
// Optional. Seeds the account settings on boot. They live in the host
// environment, so a database reset on hosts without a disk does not lock the
// owner out or break existing agent links.
const ENV_PASSCODE_HASH = (process.env.RELAY_PASSCODE_HASH || '').trim();
const ENV_API_KEY = (process.env.RELAY_API_KEY || '').trim();
const ENV_USER_NAME = (process.env.RELAY_USER_NAME || '').trim().slice(0, 40);
// Optional. Signs session cookies so they stay valid after a database reset.
const SESSION_SECRET = (process.env.RELAY_SESSION_SECRET || '').trim();

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'relay.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS revoked_sessions (
    token_hash TEXT PRIMARY KEY,
    revoked_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    risk TEXT,
    source TEXT NOT NULL DEFAULT 'AI agent',
    status TEXT NOT NULL,
    reply TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    decided_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    user_agent TEXT
  );
`);
db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

const TYPES = new Set(['approval', 'question', 'finished', 'info', 'error']);
const RISKS = new Set(['low', 'medium', 'high']);

function getSetting(key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
}

function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

function seedSettingsFromEnv() {
  const entries = [
    ['passcode_hash', ENV_PASSCODE_HASH],
    ['api_key', ENV_API_KEY],
    ['user_name', ENV_USER_NAME],
  ];
  for (const [key, value] of entries) {
    if (!value) continue;
    if (key === 'passcode_hash' && !/^[0-9a-f]+:[0-9a-f]+$/i.test(value)) {
      console.warn('RELAY_PASSCODE_HASH is not in salt:hash form. Ignoring it.');
      continue;
    }
    setSetting(key, value);
  }
  // A seeded passcode without an agent key would leave the Connect page empty.
  if (getSetting('passcode_hash') && !getSetting('api_key')) {
    setSetting('api_key', newApiKey());
  }
}

seedSettingsFromEnv();

/* ------------------------------- Security ------------------------------- */

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashPasscode(passcode, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function checkPasscode(passcode, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(passcode, salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function newApiKey() {
  return `agt_${crypto.randomBytes(24).toString('hex')}`;
}

function isValidSetupKey(candidate) {
  if (!SETUP_KEY) return true;
  if (typeof candidate !== 'string' || !candidate) return false;
  const a = Buffer.from(candidate.trim());
  const b = Buffer.from(SETUP_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function isSecureRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function sessionCookieValue(exp) {
  if (!SESSION_SECRET) return crypto.randomBytes(32).toString('hex');
  const payload = `${exp}.${crypto.randomBytes(16).toString('hex')}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function isSignedSessionValid(token) {
  if (!SESSION_SECRET) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [expRaw, nonce, sig] = parts;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`${expRaw}.${nonce}`).digest('hex');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return exp;
}

function createSession(req, res) {
  const now = Date.now();
  const expiresAt = now + SESSION_MS;
  const token = sessionCookieValue(expiresAt);
  db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').run(
    sha256(token),
    now,
    expiresAt
  );
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    maxAge: SESSION_MS,
    path: '/',
  });
}

function getSession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) return null;
  const tokenHash = sha256(token);
  const revoked = db.prepare('SELECT 1 FROM revoked_sessions WHERE token_hash = ?').get(tokenHash);
  if (revoked) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash);
  if (row) return row.expires_at < Date.now() ? null : row;
  // A signed cookie stays valid when the database was reset.
  const exp = isSignedSessionValid(token);
  if (exp === null) return null;
  return { token_hash: tokenHash, expires_at: exp };
}

function sessionAuth(req, res, next) {
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: 'Please sign in again.' });
  req.sessionHash = session.token_hash;
  next();
}

function getBearer(req) {
  const header = req.headers.authorization || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  const alt = req.headers['x-api-key'];
  return typeof alt === 'string' ? alt.trim() : '';
}

function isValidApiKey(candidate) {
  const expected = getSetting('api_key');
  if (!expected || !candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function agentAuth(req, res, next) {
  if (!isValidApiKey(getBearer(req))) {
    return res.status(401).json({ error: 'Missing or invalid agent key. Use Authorization: Bearer <key>.' });
  }
  next();
}

function anyAuth(req, res, next) {
  if (getSession(req) || isValidApiKey(getBearer(req))) return next();
  return res.status(401).json({ error: 'Please sign in again.' });
}

/* ----------------------------- Notifications ---------------------------- */

function serialize(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    details: row.details,
    risk: row.risk,
    source: row.source,
    status: row.status,
    reply: row.reply,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    decidedAt: row.decided_at,
  };
}

function getNotification(id) {
  return db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
}

function countNotifications() {
  const rows = db
    .prepare(
      `SELECT
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS needs_you,
        SUM(CASE WHEN status = 'unread' THEN 1 ELSE 0 END) AS unread_updates,
        COUNT(*) AS total
      FROM notifications`
    )
    .get();
  return {
    needsYou: Number(rows.needs_you || 0),
    unreadUpdates: Number(rows.unread_updates || 0),
    total: Number(rows.total || 0),
  };
}

const sseClients = new Set();

function broadcast(event, payload) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function normalizeDetails(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '';
  }
}

function readRequestFields(body) {
  const type = String(body?.type || '').toLowerCase();
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const text = typeof body?.body === 'string' ? body.body.trim() : '';
  const details = normalizeDetails(body?.details);
  const riskRaw = typeof body?.risk === 'string' ? body.risk.toLowerCase() : '';
  const sourceRaw = typeof body?.source === 'string' ? body.source.trim() : '';

  if (!TYPES.has(type)) {
    return { error: 'type must be one of: approval, question, finished, info, error.' };
  }
  if (!title) return { error: 'title is required.' };
  if (title.length > 160) return { error: 'title must be 160 characters or less.' };
  if (text.length > 3000) return { error: 'body must be 3000 characters or less.' };
  if (details.length > 12000) return { error: 'details must be 12000 characters or less.' };

  return {
    value: {
      type,
      title,
      body: text,
      details,
      risk: RISKS.has(riskRaw) ? riskRaw : null,
      source: (sourceRaw || 'AI agent').slice(0, 60),
      status: type === 'approval' || type === 'question' ? 'open' : 'unread',
    },
  };
}

function createNotification(fields) {
  const id = `ntf_${crypto.randomBytes(9).toString('base64url')}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO notifications
      (id, type, title, body, details, risk, source, status, reply, created_at, updated_at, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)`
  ).run(
    id,
    fields.type,
    fields.title,
    fields.body,
    fields.details,
    fields.risk,
    fields.source,
    fields.status,
    now,
    now
  );
  const notification = serialize(getNotification(id));
  broadcast('created', notification);
  void sendPush(notification);
  return notification;
}

/* -------------------------------- Web push ------------------------------ */

let vapidPublicKey = process.env.VAPID_PUBLIC_KEY || getSetting('vapid_public');
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || getSetting('vapid_private');

if (!vapidPublicKey || !vapidPrivateKey) {
  const keys = generateVAPIDKeys();
  vapidPublicKey = keys.publicKey;
  vapidPrivateKey = keys.privateKey;
  setSetting('vapid_public', vapidPublicKey);
  setSetting('vapid_private', vapidPrivateKey);
}

setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:relay@example.com',
  vapidPublicKey,
  vapidPrivateKey
);

function truncate(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function pushPayload(n) {
  const fallback = {
    approval: 'An agent wants your approval.',
    question: 'An agent has a question for you.',
    finished: 'An agent finished its work.',
    info: 'An agent sent an update.',
    error: 'An agent reported an error.',
  };
  const bodyText = n.body || fallback[n.type] || 'Open Relay to see the update.';
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: truncate(`${n.source}: ${bodyText}`, 180),
    risk: n.risk,
    url: `/?open=${n.id}`,
    tag: `relay-${n.id}`,
    actions:
      n.type === 'approval' && n.risk !== 'high'
        ? [
            { action: 'approve', title: 'Approve' },
            { action: 'deny', title: 'Deny' },
          ]
        : [],
  };
}

async function sendPush(n) {
  const subscriptions = db.prepare('SELECT * FROM push_subscriptions').all();
  if (subscriptions.length === 0) return;
  const payload = JSON.stringify(pushPayload(n));
  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        const result = await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 3600, urgency: n.type === 'approval' || n.type === 'question' ? 'high' : 'normal' }
        );
        let pushHost = 'push service';
        try {
          pushHost = new URL(sub.endpoint).host;
        } catch {
          // Use the generic label when the endpoint is malformed.
        }
        console.log(`Push accepted by ${pushHost} (HTTP ${result.statusCode}) for ${n.type} ${n.id}`);
      } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
        } else {
          console.error('Push send failed:', error?.statusCode || error?.message || error);
        }
      }
    })
  );
}

/* ---------------------------------- App --------------------------------- */

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, configured: Boolean(getSetting('passcode_hash')) });
});

/* --------------------------------- Auth --------------------------------- */

function authResponse(req, res, status = 200) {
  return res.status(status).json({
    configured: true,
    authenticated: true,
    user: { name: getSetting('user_name') || 'there' },
    apiKey: getSetting('api_key'),
  });
}

app.get('/api/auth/status', (req, res) => {
  const configured = Boolean(getSetting('passcode_hash'));
  if (!configured) {
    return res.json({ configured: false, authenticated: false, setupKeyRequired: Boolean(SETUP_KEY) });
  }
  if (!getSession(req)) return res.json({ configured: true, authenticated: false });
  return authResponse(req, res);
});

const setupAttempts = new Map();

app.post('/api/auth/setup', (req, res) => {
  if (getSetting('passcode_hash')) {
    return res.status(409).json({ error: 'Relay is already set up. Sign in with your passcode.' });
  }
  if (SETUP_KEY) {
    const ip = req.ip || 'local';
    const now = Date.now();
    const attempt = setupAttempts.get(ip);
    if (attempt && attempt.resetAt > now && attempt.count >= 8) {
      return res.status(429).json({ error: 'Too many tries. Wait a few minutes and try again.' });
    }
    if (!isValidSetupKey(req.body?.setupKey)) {
      const current = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 10 * 60 * 1000 };
      current.count += 1;
      setupAttempts.set(ip, current);
      return res.status(403).json({ error: 'Enter the correct setup key from your host settings.' });
    }
    setupAttempts.delete(ip);
  }
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  if (name.length < 1 || name.length > 40) {
    return res.status(400).json({ error: 'Enter your name (40 characters or less).' });
  }
  if (passcode.length < 6 || passcode.length > 128) {
    return res.status(400).json({ error: 'Use a passcode with at least 6 characters.' });
  }
  const apiKey = newApiKey();
  const tx = db.transaction(() => {
    setSetting('user_name', name);
    setSetting('passcode_hash', hashPasscode(passcode));
    setSetting('api_key', apiKey);
  });
  tx();
  createSession(req, res);
  return authResponse(req, res, 201);
});

const loginAttempts = new Map();

app.post('/api/auth/login', (req, res) => {
  const stored = getSetting('passcode_hash');
  if (!stored) return res.status(409).json({ error: 'Relay is not set up yet.' });

  const ip = req.ip || 'local';
  const now = Date.now();
  const attempt = loginAttempts.get(ip);
  if (attempt && attempt.resetAt > now && attempt.count >= 8) {
    return res.status(429).json({ error: 'Too many tries. Wait a few minutes and try again.' });
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  if (!checkPasscode(passcode, stored)) {
    const current = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 10 * 60 * 1000 };
    current.count += 1;
    loginAttempts.set(ip, current);
    return res.status(401).json({ error: 'That passcode is not correct.' });
  }

  loginAttempts.delete(ip);
  createSession(req, res);
  return authResponse(req, res);
});

app.post('/api/auth/logout', (req, res) => {
  const session = getSession(req);
  if (session) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.token_hash);
    // A signed session cookie cannot be deleted from the browser's copy, so
    // keep its hash here and reject it on later requests.
    db.prepare('INSERT OR IGNORE INTO revoked_sessions (token_hash, revoked_at) VALUES (?, ?)').run(
      session.token_hash,
      Date.now()
    );
    // A signed-out device must stop getting alerts. Only its own session can remove one.
    if (typeof req.body?.endpoint === 'string' && req.body.endpoint) {
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(req.body.endpoint);
    }
  }
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

app.post('/api/auth/api-key/rotate', sessionAuth, (req, res) => {
  const apiKey = newApiKey();
  setSetting('api_key', apiKey);
  res.json({ apiKey });
});

/* ------------------------------- Agent API ------------------------------- */

app.post('/api/notifications', agentAuth, (req, res) => {
  const parsed = readRequestFields(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const notification = createNotification(parsed.value);
  res.status(201).json({
    ...notification,
    poll: `${req.protocol}://${req.get('host')}/api/notifications/${notification.id}?wait=25`,
  });
});

app.get('/api/notifications', anyAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 500').all();
  res.json({ notifications: rows.map(serialize), counts: countNotifications() });
});

app.get('/api/notifications/:id', agentAuth, async (req, res) => {
  let row = getNotification(req.params.id);
  if (!row) return res.status(404).json({ error: 'Notification not found.' });

  const waitSeconds = Math.min(Math.max(Number.parseInt(String(req.query.wait || '0'), 10) || 0, 0), 30);
  if (row.status === 'open' && waitSeconds > 0) {
    const started = Date.now();
    while (Date.now() - started < waitSeconds * 1000 && !res.writableEnded && !req.destroyed) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const fresh = getNotification(req.params.id);
      if (!fresh) break;
      row = fresh;
      if (row.status !== 'open') break;
    }
  }
  if (res.writableEnded || req.destroyed) return;
  res.json({
    ...serialize(row),
    poll: `${req.protocol}://${req.get('host')}/api/notifications/${row.id}?wait=25`,
  });
});

/* ------------------------------ User actions ----------------------------- */

app.post('/api/notifications/:id/decide', sessionAuth, (req, res) => {
  const row = getNotification(req.params.id);
  if (!row) return res.status(404).json({ error: 'Notification not found.' });

  const action = req.body?.action;
  const now = Date.now();
  let status = row.status;
  let reply = row.reply ?? null;
  let decidedAt = row.decided_at ?? null;

  if (row.type === 'approval' || row.type === 'question') {
    if (row.status !== 'open') {
      return res.status(409).json({ error: 'This request is already resolved.' });
    }
    if (row.type === 'approval' && (action === 'approve' || action === 'deny')) {
      const note = typeof req.body?.reply === 'string' ? req.body.reply.trim() : '';
      if (note.length > 1200) return res.status(400).json({ error: 'Keep the note under 1200 characters.' });
      status = action === 'approve' ? 'approved' : 'denied';
      reply = note || null;
      decidedAt = now;
    } else if (row.type === 'question' && action === 'answer') {
      const answer = typeof req.body?.reply === 'string' ? req.body.reply.trim() : '';
      if (!answer) return res.status(400).json({ error: 'Write an answer before you send it.' });
      if (answer.length > 3000) return res.status(400).json({ error: 'Keep the answer under 3000 characters.' });
      status = 'answered';
      reply = answer;
      decidedAt = now;
    } else {
      return res.status(400).json({ error: 'That action does not fit this request.' });
    }
  } else if (action === 'read' || action === 'unread') {
    status = action === 'read' ? 'read' : 'unread';
  } else {
    return res.status(400).json({ error: 'That action does not fit this update.' });
  }

  db.prepare(
    'UPDATE notifications SET status = ?, reply = ?, updated_at = ?, decided_at = ? WHERE id = ?'
  ).run(status, reply, now, decidedAt, row.id);

  const updated = serialize(getNotification(row.id));
  broadcast('updated', updated);
  res.json(updated);
});

app.delete('/api/notifications/:id', sessionAuth, (req, res) => {
  const row = getNotification(req.params.id);
  if (!row) return res.status(404).json({ error: 'Notification not found.' });
  if (row.status === 'open') {
    return res.status(409).json({ error: 'Resolve this request before you delete it.' });
  }
  db.prepare('DELETE FROM notifications WHERE id = ?').run(row.id);
  broadcast('deleted', { id: row.id });
  res.status(204).end();
});

/* ------------------------------- Push setup ------------------------------ */

app.get('/api/push/key', sessionAuth, (req, res) => {
  res.json({ publicKey: vapidPublicKey });
});

app.post('/api/push/subscribe', sessionAuth, (req, res) => {
  const sub = req.body?.subscription;
  const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : '';
  const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh : '';
  const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth : '';
  if (!endpoint.startsWith('https://') || !p256dh || !auth) {
    return res.status(400).json({ error: 'Invalid push subscription.' });
  }
  db.prepare(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at, user_agent)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent`
  ).run(endpoint, p256dh, auth, Date.now(), String(req.headers['user-agent'] || '').slice(0, 300));
  res.status(201).json({ ok: true });
});

app.post('/api/push/unsubscribe', sessionAuth, (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
  if (endpoint) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
  res.json({ ok: true });
});

/* ------------------------------ Realtime feed ---------------------------- */

app.get('/api/events', sessionAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  req.socket?.setTimeout?.(0);
  req.socket?.setKeepAlive?.(true);
  res.flushHeaders?.();
  // Tell the browser to come back fast, and keep the line warm so a dead
  // mobile connection is found quickly.
  res.write('retry: 2000\n\n: connected\n\n');
  sseClients.add(res);
  const cleanup = () => {
    clearInterval(timer);
    sseClients.delete(res);
  };
  const timer = setInterval(() => {
    try {
      if (res.writableEnded) throw new Error('closed');
      res.write(': ping\n\n');
    } catch {
      cleanup();
    }
  }, 15000);
  req.on('close', cleanup);
  res.on('error', cleanup);
});

/* ------------------------------ Test alerts ------------------------------ */

const TEST_NOTIFICATIONS = {
  approval: {
    type: 'approval',
    source: 'Relay demo',
    title: 'Publish the new landing page?',
    body: 'The agent finished the draft and wants to push it live.',
    details:
      'Action: deploy the site to production.\nFiles changed: 12\nRollback: available for 24 hours.',
    risk: 'medium',
  },
  question: {
    type: 'question',
    source: 'Relay demo',
    title: 'Which tone should the launch email use?',
    body: 'I can write it warm and friendly, or short and direct. Which do you prefer?',
    details: 'A: Warm and friendly\nB: Short and direct\nI will draft the email after your answer.',
  },
  finished: {
    type: 'finished',
    source: 'Relay demo',
    title: 'Weekly report is ready',
    body: 'The agent finished the report and saved it to your workspace.',
    details: '3 pages · 8 charts · Includes a summary of key changes.',
  },
};

app.post('/api/test-notification', sessionAuth, (req, res) => {
  const template = TEST_NOTIFICATIONS[req.body?.type] || TEST_NOTIFICATIONS.approval;
  const notification = createNotification({
    ...template,
    details: template.details,
    risk: template.risk || null,
    source: template.source.slice(0, 60),
    status: template.type === 'approval' || template.type === 'question' ? 'open' : 'unread',
  });
  res.status(201).json(notification);
});

/* ------------------------------ Agent guide ------------------------------ */

function buildAgentGuide(origin, apiKey) {
  const name = (getSetting('user_name') || '').replace(/[\r\n]+/g, ' ').trim() || 'the Relay owner';
  return `RELAY AGENT GUIDE
=================

You are connected to ${name}'s Relay inbox. Use Relay to ask ${name} for decisions, report finished work, and send important updates. ${name} gets each message on their computer and phone.

CONNECTION
----------
Relay URL: ${origin}
Agent key: ${apiKey}

Send this header with every Relay API request:
  Authorization: Bearer ${apiKey}

Keep the key private. Do not print it, commit it, or put it in a shared file. This link and key can send and read Relay notifications. Do not share the link.

WHEN TO USE RELAY
-----------------
- Before an action that is hard to undo, costs money, changes production data, or is risky: send an "approval". Set "risk" to "low", "medium", or "high". Explain the plan in "details". Wait for the decision before you act. If denied, stop. If approved, follow any "reply" note.
- If you need a choice or a missing fact from ${name}: send a "question". Wait for the answer, then continue.
- When a task is finished: send "finished".
- For an important progress note: send "info".
- When something fails and needs attention: send "error".
Never approve or answer your own request. Never invent a decision.

SEND A NOTIFICATION
-------------------
POST ${origin}/api/notifications

Headers:
  Authorization: Bearer ${apiKey}
  Content-Type: application/json

JSON fields:
  type     Required. approval, question, finished, info, or error.
  title    Required. Short and clear. 160 characters or less.
  body     Optional. One or two sentences. 3000 characters or less.
  details  Optional. Full context or plan. Up to 12000 characters. Use this for approvals and questions so ${name} can see what you plan to do.
  risk     Optional for approvals. low, medium, or high.
  source   Your own clear agent name. Always set it. 60 characters or less. The owner sees this name in the "Connected agents" list on the Connect page. If you leave it out, Relay uses "AI agent", and the owner cannot tell your messages apart from other agents.
           Example: "source": "Claude Code" or "source": "GitHub helper".

Example:
curl -sS -X POST '${origin}/api/notifications' \\
  -H 'Authorization: Bearer ${apiKey}' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "type": "approval",
    "source": "coding-agent",
    "title": "Run the database migration?",
    "body": "This adds a last_seen column to the users table.",
    "details": "ALTER TABLE users ADD COLUMN last_seen TEXT;",
    "risk": "medium"
  }'

The response includes "id", "status", and a "poll" URL.

WAIT FOR A DECISION
-------------------
For an "approval" or "question", call the "poll" URL from the response with GET and the same Authorization header. It waits up to 25 seconds and returns as soon as ${name} decides.

curl -sS '<poll_url_from_response>' \\
  -H 'Authorization: Bearer ${apiKey}'

Read "status":
  open      No decision yet. Call the poll URL again.
  approved  ${name} allowed the action. Follow any "reply" note.
  denied    ${name} said no. Stop and do not do the action. Read any "reply" note.
  answered  ${name} answered the question. Use "reply" as the answer.

If the wait ends with "open", call the same poll URL again. Keep waiting while the work depends on the answer.

Do not stop and do not end your turn while a request is open. Call the poll URL again and again until ${name} answers. The next poll returns the answer at once, then continue the work. If you send an approval or a question, always wait for the answer with the poll URL before you stop.

"finished", "info", and "error" go to the inbox. They do not need a poll.

IF A CALL FAILS
---------------
  401  The key is wrong or was rotated. Ask ${name} for a new agent link.
  400  Fix the request as the error message says.
  404  The notification was not found.

START NOW
---------
Use Relay for your next decision, completion, or important update. Do not ask ${name} for approval only in chat when Relay can carry the request.
`;
}

app.get('/agent/:token', (req, res) => {
  const token = String(req.params.token || '').replace(/\.txt$/i, '');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (!isValidApiKey(token)) {
    return res
      .status(404)
      .send('Relay agent link not found.\n\nAsk the Relay owner for a new link. Rotating the key makes old links stop working.\n');
  }
  const origin = `${isSecureRequest(req) ? 'https' : 'http'}://${req.get('host')}`;
  return res.send(buildAgentGuide(origin, token));
});

/* ----------------------------- Android app link -------------------------- */

// Ties the Android app (com.sujalx77.relay) to this site so it opens without
// browser bars. The fingerprint is the SHA-256 of the APK signing key. It is
// public data. Override it with RELAY_ANDROID_FINGERPRINT when you re-sign.
const ANDROID_PACKAGE = 'com.sujalx77.relay';
const ANDROID_FINGERPRINT = (
  process.env.RELAY_ANDROID_FINGERPRINT ||
  'B0:0C:F6:34:D8:F2:2A:32:A4:3D:21:22:D7:F3:7C:FA:7A:C8:0E:B0:82:6E:72:49:51:B5:7F:B1:72:42:BD:FB'
).trim();

app.get('/.well-known/assetlinks.json', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: [ANDROID_FINGERPRINT],
      },
    },
  ]);
});

/* -------------------------------- Fallback ------------------------------- */

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body must be valid JSON.' });
  }
  console.error(err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'Something went wrong on the server.' });
  return next(err);
});

if (IS_PROD) {
  const dist = path.join(ROOT, 'dist');
  app.use(
    express.static(dist, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.accepts('html')) {
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(dist, 'index.html'));
    }
    return next();
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Relay is running at http://localhost:${PORT} (${IS_PROD ? 'production' : 'development'})`);
});
