import express from 'express'; import http from 'http'; import cors from 'cors';
import crypto from 'crypto'; import { Server } from 'socket.io';

const PORT = process.env.PORT || 3001;
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173').split(',').map(s => s.trim());
const KEY_TTL = 5 * 60e3, SESSION_TTL = 12 * 3600e3;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const CMDS = new Set(['LOCK', 'UNLOCK', 'START', 'STOP', 'HEADLIGHTS', 'HORN', 'TRUNK', 'WINDOWS']);

const sessions = new Map(), byKey = new Map(), byToken = new Map();
const rand = n => Array.from({ length: n }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');
const token = () => crypto.randomBytes(32).toString('hex');
const room = id => `s:${id}`;

// ---- tiny fixed-window rate limiter
const hits = new Map();
const hit = (k, max, win) => { const n = Date.now(), h = hits.get(k); if (!h || n > h.r) { hits.set(k, { c: 1, r: n + win }); return true; } return ++h.c <= max; };
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (n > h.r) hits.delete(k); }, 60e3).unref();

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: ORIGINS })); app.use(express.json({ limit: '2kb' }));
const rl = (name, max, win) => (req, res, next) => hit(`${name}:${req.ip}`, max, win) ? next() : res.status(429).json({ error: 'RATE_LIMITED', message: 'Too many attempts. Wait a minute.' });
const bearer = req => (req.headers.authorization || '').replace('Bearer ', '');
const displayAuth = (req, res, next) => {
  const e = byToken.get(bearer(req)); const s = e && sessions.get(e.sid);
  if (!s || e.role !== 'display' || s.id !== req.params.id) return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid session token.' });
  req.s = s; next();
};
function newKey(s) {
  if (s.key) byKey.delete(s.key);
  let k; do { k = rand(8); } while (byKey.has(k));
  s.key = k; s.keyExp = Date.now() + KEY_TTL; byKey.set(k, s.id);
}
function presence(s) {
  const on = r => [...io.sockets.sockets.values()].some(x => x.data.sid === s.id && x.data.role === r);
  return { display: on('display'), controller: on('controller'), claimed: !!s.controllerToken };
}
const pushPresence = s => io.to(room(s.id)).emit('presence', presence(s));

app.get('/health', (_, res) => res.json({ ok: true }));

app.post('/api/sessions', rl('create', 10, 60e3), (req, res) => {
  const s = { id: crypto.randomUUID(), created: Date.now(), state: null, seen: new Set(), controllerToken: null };
  newKey(s); sessions.set(s.id, s);
  const t = token(); s.displayToken = t; byToken.set(t, { sid: s.id, role: 'display' });
  res.json({ sessionId: s.id, key: s.key, expiresAt: s.keyExp, token: t });
});

app.post('/api/sessions/:id/regenerate', displayAuth, (req, res) => {
  if (req.s.controllerToken) return res.status(409).json({ error: 'ALREADY_CLAIMED', message: 'A controller is already paired.' });
  newKey(req.s); res.json({ key: req.s.key, expiresAt: req.s.keyExp });
});

app.delete('/api/sessions/:id', displayAuth, (req, res) => { destroy(req.s, 'SESSION_CLOSED'); res.json({ ok: true }); });

app.post('/api/pair', rl('pair', 8, 60e3), (req, res) => {
  const key = String(req.body?.key || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(key)) return res.status(400).json({ error: 'BAD_FORMAT', message: 'Key must be 8 letters or digits.' });
  const s = sessions.get(byKey.get(key));
  if (!s) return res.status(404).json({ error: 'KEY_NOT_FOUND', message: 'No vehicle uses this key.' });
  if (Date.now() > s.keyExp) return res.status(410).json({ error: 'KEY_EXPIRED', message: 'This key expired. Generate a new one on the vehicle.' });
  if (s.controllerToken) return res.status(409).json({ error: 'ALREADY_CLAIMED', message: 'This vehicle already has a controller.' });
  if (!presence(s).display) return res.status(409).json({ error: 'VEHICLE_OFFLINE', message: 'The vehicle display is not connected.' });
  const t = token(); s.controllerToken = t; byToken.set(t, { sid: s.id, role: 'controller' });
  byKey.delete(key); s.key = null; // single use
  res.json({ sessionId: s.id, token: t });
});

function destroy(s, reason) {
  io.to(room(s.id)).emit('session:closed', { reason });
  io.in(room(s.id)).disconnectSockets(true);
  byToken.delete(s.displayToken); byToken.delete(s.controllerToken); byKey.delete(s.key); sessions.delete(s.id);
}
setInterval(() => { const n = Date.now(); for (const s of sessions.values()) if (n - s.created > SESSION_TTL) destroy(s, 'SESSION_EXPIRED'); }, 30e3).unref();

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGINS }, pingInterval: 5000, pingTimeout: 8000, maxHttpBufferSize: 1e4 });

io.use((socket, next) => { // role comes ONLY from the server-side token table
  const e = byToken.get(socket.handshake.auth?.token); const s = e && sessions.get(e.sid);
  if (!s) return next(new Error('UNAUTHORIZED'));
  socket.data = { sid: s.id, role: e.role }; next();
});

io.on('connection', socket => {
  const { sid, role } = socket.data; const s = sessions.get(sid);
  socket.join(room(sid));
  socket.emit('hello', { role, sessionId: sid, state: s.state, presence: presence(s), keyExp: s.keyExp, key: role === 'display' ? s.key : undefined });
  pushPresence(s);
  socket.on('disconnect', () => { const x = sessions.get(sid); if (x) pushPresence(x); });

  if (role === 'display') {
    socket.on('state', st => {
      if (!st || typeof st !== 'object') return;
      const n = v => (Number.isFinite(v) ? v : 0), b = v => !!v;
      s.state = { locked: b(st.locked), engine: b(st.engine), headlights: b(st.headlights), trunk: b(st.trunk), windows: b(st.windows),
        speed: Math.round(n(st.speed)), rpm: Math.round(n(st.rpm)), fuel: Math.round(n(st.fuel)), battery: Math.round(n(st.battery)), gear: String(st.gear || 'P').slice(0, 2), at: Date.now() };
      socket.to(room(sid)).emit('state', s.state);
    });
  }

  if (role === 'controller') {
    let tokens = 6, last = Date.now();
    socket.on('command', async (msg, ack) => {
      if (typeof ack !== 'function') return;
      const n = Date.now(); tokens = Math.min(6, tokens + (n - last) / 500); last = n;
      if (tokens < 1) return ack({ ok: false, error: 'RATE_LIMITED' }); tokens--;
      if (!msg || !CMDS.has(msg.type) || typeof msg.id !== 'string' || msg.id.length > 64) return ack({ ok: false, error: 'INVALID_COMMAND' });
      if (s.seen.has(msg.id)) return ack({ ok: false, error: 'DUPLICATE' });
      s.seen.add(msg.id); if (s.seen.size > 500) s.seen.delete(s.seen.values().next().value);
      if (!presence(s).display) return ack({ ok: false, error: 'VEHICLE_OFFLINE' });
      try {
        const [r] = await io.in(room(sid)).fetchSockets().then(all => all.filter(x => x.data.role === 'display'))
          .then(d => d[0].timeout(4000).emitWithAck('command', { id: msg.id, type: msg.type }));
        ack(r || { ok: false, error: 'NO_RESPONSE' });
      } catch { ack({ ok: false, error: 'VEHICLE_TIMEOUT' }); }
    });
  }
});

server.listen(PORT, () => console.log(`M5 key server on :${PORT}`));
