import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import QRCode from 'qrcode';
import Display from './Display.jsx';
import Controller from './Controller.jsx';
import { sfx } from './audio.js';

export const API = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const GEN = ['Initializing connection', 'Connecting to server', 'Creating vehicle session', 'Generating secure key', 'Waiting for another device', 'Connection established', 'Successfully paired'];
const ENT = ['Initializing', 'Validating connection key', 'Connecting to server', 'Locating vehicle', 'Authenticating device', 'Establishing secure channel', 'Synchronizing vehicle data', 'Connection successful'];

const openSocket = token => new Promise((res, rej) => {
  const s = io(API, { auth: { token }, reconnection: true, reconnectionDelay: 1000 });
  s.once('hello', h => res({ s, h }));
  s.once('connect_error', e => { s.close(); rej(new Error(e.message === 'UNAUTHORIZED' ? 'Session is no longer valid.' : 'Cannot reach the server.')); });
});

function Steps({ list, n }) {
  return <ul className="steps">{list.map((t, i) => <li key={t} className={i < n ? 'done' : i === n ? 'act' : ''}><i />{t}</li>)}</ul>;
}

export default function App() {
  const [screen, setScreen] = useState('boot');
  const [n, setN] = useState(0); const [err, setErr] = useState('');
  const [info, setInfo] = useState(null); const [qr, setQr] = useState('');
  const [typed, setTyped] = useState(new URLSearchParams(location.search).get('key') || '');
  const [left, setLeft] = useState(0); const [pres, setPres] = useState({});
  const live = useRef(null); const sess = useRef(null);

  const finish = (role, token, s, h) => { sess.current = { role, token }; sessionStorage.setItem('m5sess', JSON.stringify({ role, token })); live.current = { s, h, role }; setScreen('live'); };
  const reset = () => { live.current?.s?.close(); live.current = null; sess.current = null; sessionStorage.removeItem('m5sess'); setScreen('home'); setErr(''); setN(0); setInfo(null); setPres({}); };

  useEffect(() => { // resume a valid session
    const saved = JSON.parse(sessionStorage.getItem('m5sess') || 'null');
    if (!saved) return setScreen(new URLSearchParams(location.search).get('key') ? 'enter' : 'home');
    openSocket(saved.token).then(({ s, h }) => { live.current = { s, h, role: h.role }; sess.current = saved; setScreen('live'); }).catch(reset);
  }, []);

  useEffect(() => { if (info?.key) QRCode.toDataURL(`${location.origin}/?key=${info.key}`, { margin: 1, width: 220, color: { dark: '#eef2f7', light: '#0a0d13' } }).then(setQr); }, [info?.key]);
  useEffect(() => { if (screen !== 'gen' || !info) return; const t = setInterval(() => setLeft(Math.max(0, Math.round((info.expiresAt - Date.now()) / 1000))), 500); return () => clearInterval(t); }, [screen, info]);

  async function generate() {
    setScreen('gen'); setN(1); setErr(''); setPres({});
    try {
      const r = await fetch(API + '/api/sessions', { method: 'POST' }); const j = await r.json();
      if (!r.ok) throw new Error(j.message || j.error);
      setInfo(j); setN(4);
      const { s, h } = await openSocket(j.token); setPres(h.presence);
      s.on('presence', p => { setPres(p); if (p.controller) { setN(7); sfx.unlock(); setTimeout(() => finish('display', j.token, s, h), 1200); } else if (p.claimed === false) setN(4); });
      s.on('session:closed', reset); live.current = { s, h, role: 'display' }; sess.current = { role: 'display', token: j.token };
    } catch (e) { setErr(e.message); setN(0); }
  }
  async function regenerate() {
    const r = await fetch(`${API}/api/sessions/${info.sessionId}/regenerate`, { method: 'POST', headers: { Authorization: 'Bearer ' + info.token } });
    const j = await r.json(); if (r.ok) setInfo(i => ({ ...i, ...j })); else setErr(j.message);
  }
  async function cancel() {
    if (info) await fetch(`${API}/api/sessions/${info.sessionId}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + info.token } }).catch(() => {});
    reset();
  }
  async function connect() {
    setErr(''); const key = typed.trim().toUpperCase(); setN(1);
    if (!/^[A-Z0-9]{8}$/.test(key)) { setN(0); return setErr('Key must be 8 letters or digits.'); }
    try {
      const r = await fetch(API + '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.message || j.error);
      setN(5); const { s, h } = await openSocket(j.token); setN(8);
      s.on('session:closed', reset); setTimeout(() => finish('controller', j.token, s, h), 900);
    } catch (e) { setErr(e.message); setN(0); }
  }

  if (screen === 'boot') return null;
  if (screen === 'live') return live.current.role === 'display' ? <Display sock={live.current.s} hello={live.current.h} session={info || { sessionId: live.current.h.sessionId, token: sess.current.token }} onExit={cancel} /> : <Controller sock={live.current.s} hello={live.current.h} onExit={reset} />;

  return <><div className="mbar" /><div className="wrap">
    <h1 style={{ fontSize: 40, marginTop: 24 }}>BMW M5<br />Digital Key</h1>
    <p className="dim" style={{ margin: 0 }}>Your phone. Your key. Your BMW.</p>

    {screen === 'home' && <div className="panel" style={{ display: 'grid', gap: 12 }}>
      <button className="pri" onClick={generate}>Generate connection key</button>
      <span className="dim" style={{ fontSize: 14, marginTop: -4 }}>Use this device as the virtual M5.</span>
      <button onClick={() => setScreen('enter')}>Enter connection key</button>
      <span className="dim" style={{ fontSize: 14, marginTop: -4 }}>Use this device as the digital key.</span>
    </div>}

    {screen === 'enter' && <div className="panel" style={{ display: 'grid', gap: 14 }}>
      <h2>Enter vehicle connection key</h2>
      <input value={typed} maxLength={8} autoCapitalize="characters" placeholder="M5X8K92P" onChange={e => setTyped(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))} disabled={n > 0} />
      {n > 0 && <Steps list={ENT} n={n} />}
      {err && <div className="err">{err}</div>}
      <div className="row"><button onClick={() => { setScreen('home'); setN(0); setErr(''); }} disabled={n > 0}>Back</button><button className="pri" onClick={connect} disabled={n > 0}>Connect</button></div>
    </div>}

    {screen === 'gen' && <div className="panel" style={{ display: 'grid', gap: 12 }}>
      {info ? <>
        <h2>Your vehicle is ready</h2>
        <div className="key">{info.key}</div>
        {qr && <img src={qr} alt="Pairing QR code" width="180" height="180" style={{ margin: '0 auto', borderRadius: 12 }} />}
        <div className="dim" style={{ textAlign: 'center' }}>{n < 6 ? (left > 0 ? `Waiting for controller · key expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Key expired') : 'Controller connected'}</div>
        <div className="dim" style={{ textAlign: 'center', fontSize: 13 }}>Server {pres.display ? <span className="ok">connected</span> : <span className="err">offline</span>}</div>
      </> : <h2>Creating vehicle session</h2>}
      <Steps list={GEN} n={n} />
      {err && <div className="err">{err}</div>}
      <div className="row">
        <button onClick={() => navigator.clipboard?.writeText(info?.key || '')} disabled={!info}>Copy key</button>
        <button onClick={regenerate} disabled={!info || n >= 6}>New key</button>
        <button onClick={cancel}>Cancel</button>
      </div>
    </div>}
  </div></>;
}
