import { useEffect, useState } from 'react';
import { sfx, setMuted } from './audio.js';
import { Roundel } from './Gauges.jsx';

const ICON = {
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  unlock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
  power: <><path d="M12 3v8" /><path d="M6.5 6.5a7 7 0 1 0 11 0" /></>,
  lights: <><path d="M3 7h4M3 12h4M3 17h4" /><path d="M10 5c6 0 9 3 9 7s-3 7-9 7z" /></>,
  horn: <><path d="M4 10v4h4l5 4V6l-5 4z" /><path d="M16 9a4 4 0 0 1 0 6" /></>,
  trunk: <><path d="M3 16v-3l2-4h9l4 3h3v4" /><circle cx="7" cy="17" r="1.6" /><circle cx="16" cy="17" r="1.6" /></>,
  windows: <><path d="M4 17l2-7h9l5 4v3z" /><path d="M10 10v4" /></>,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" />,
  more: <><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></>,
  home: <path d="M4 11l8-7 8 7v9H4z" />, status: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2 2M16.4 16.4l2 2M5.6 18.4l2-2M16.4 7.6l2-2" /></>,
  shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />, fuel: <><rect x="5" y="4" width="9" height="16" rx="1.5" /><path d="M14 9h3l2 2v7" /></>,
  batt: <><rect x="3" y="8" width="16" height="9" rx="1.5" /><path d="M21 11v3" /></>,
};
const Ic = ({ n, s = 26 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ICON[n]}</svg>;

const BTNS = [['UNLOCK', 'Unlock', 'unlock'], ['START', 'Start Engine', 'power'], ['LOCK', 'Lock', 'lock'], ['HEADLIGHTS', 'Lights', 'lights'], ['HORN', 'Horn', 'horn'], ['TRUNK', 'Trunk', 'trunk'], ['WINDOWS', 'Windows', 'windows'], ['STOP', 'Stop Engine', 'stop']];
const ERR = { VEHICLE_OFFLINE: 'Vehicle offline', VEHICLE_LOCKED: 'Unlock the vehicle first', ENGINE_RUNNING: 'Stop the engine first', VEHICLE_MOVING: 'Vehicle is moving', ALREADY_RUNNING: 'Engine already running', TRUNK_OPEN: 'Close the trunk first', RATE_LIMITED: 'Too fast, slow down', VEHICLE_TIMEOUT: 'Vehicle did not respond', DUPLICATE: 'Duplicate command' };

function Front({ lit }) {
  const g = lit ? '#2a7bff' : '#1a3a77';
  return <svg viewBox="0 0 200 110" className="front"><defs><radialGradient id="gl"><stop offset="0" stopColor="#2a7bff" stopOpacity=".5" /><stop offset="1" stopColor="#2a7bff" stopOpacity="0" /></radialGradient></defs>
    <ellipse cx="100" cy="100" rx="90" ry="8" fill="url(#gl)" /><path d="M18 84 Q22 44 60 36 Q100 28 140 36 Q178 44 182 84 L186 96 H14z" fill="#0a0d14" stroke="#243047" strokeWidth="1.5" />
    <path d="M56 38 Q100 26 144 38 L136 54 H64z" fill="#06080c" stroke="#243047" />
    <path d="M26 66 Q40 56 72 62" stroke={g} strokeWidth="4" fill="none" strokeLinecap="round" /><path d="M174 66 Q160 56 128 62" stroke={g} strokeWidth="4" fill="none" strokeLinecap="round" />
    <rect x="76" y="66" width="22" height="18" rx="3" fill="#05070b" stroke="#2c3750" /><rect x="102" y="66" width="22" height="18" rx="3" fill="#05070b" stroke="#2c3750" />
    <rect x="84" y="88" width="32" height="8" rx="2" fill="#0d1118" stroke="#2c3750" /><text x="100" y="95" fontSize="7" fill="#eef2f7" textAnchor="middle">M5</text></svg>;
}

export default function Controller({ sock, hello, onExit }) {
  const [st, setSt] = useState(hello.state); const [pres, setPres] = useState(hello.presence);
  const [conn, setConn] = useState(sock.connected); const [pend, setPend] = useState(null); const [log, setLog] = useState([]);
  const [tab, setTab] = useState('home'); const [more, setMore] = useState(false); const [mute, setMute] = useState(false);
  useEffect(() => {
    const h = { state: setSt, presence: setPres, connect: () => setConn(true), disconnect: () => setConn(false) };
    Object.entries(h).forEach(([k, f]) => sock.on(k, f)); return () => Object.entries(h).forEach(([k, f]) => sock.off(k, f));
  }, [sock]);
  const online = conn && pres.display;
  const send = type => {
    if (!online || pend) return; sfx.click(); setPend(type);
    sock.timeout(6000).emit('command', { id: crypto.randomUUID(), type }, (e, r) => {
      setPend(null); const ok = !e && r?.ok; const msg = ok ? 'Confirmed' : ERR[r?.error] || (e ? 'No response' : r?.error);
      if (ok) { setSt(r.state); if (type === 'LOCK') sfx.lock(); if (type === 'UNLOCK') sfx.unlock(); }
      setLog(l => [{ t: new Date().toLocaleTimeString(), type, ok, msg }, ...l].slice(0, 8));
    });
  };
  const active = { START: st?.engine, STOP: st && !st.engine, HEADLIGHTS: st?.headlights, TRUNK: st?.trunk, WINDOWS: st?.windows };
  const History = () => <div className="panel" style={{ fontSize: 14 }}><b>Command history</b>{log.length === 0 && <div className="dim">No commands yet.</div>}{log.map((x, i) => <div key={i} className={x.ok ? 'ok' : 'err'}>{x.t} · {x.type} · {x.msg}</div>)}</div>;

  return <div className="phone">
    <div className="mbar" />
    <header className="phead"><Roundel size={52} /><h1><span className="mstripe" />BMW M5</h1>
      <div className={'conn ' + (online ? 'up' : 'down')}><i />{online ? 'Connected' : conn ? 'Vehicle offline' : 'Reconnecting'}</div>
      <small>{online ? 'Vehicle online' : 'Controls disabled'}{st?.at ? ` · synced ${new Date(st.at).toLocaleTimeString()}` : ''}</small></header>

    {tab === 'home' && <>
      <Front lit={!!st?.headlights} />
      <div className="lockrow"><span className={st && !st.locked ? 'ok' : ''}><Ic n={st && !st.locked ? 'unlock' : 'lock'} s={30} /></span><div><b>{st ? (st.locked ? 'Locked' : 'Unlocked') : 'Unknown'}</b><small>{st ? (st.locked ? 'Vehicle is locked' : 'Vehicle is unlocked') : 'Waiting for vehicle data'}</small></div></div>
      <div className="pgrid">
        {BTNS.map(([t, l, ic]) => <button key={t} className={(active[t] ? 'act ' : '') + (pend === t ? 'pend' : '')} disabled={!online || !!pend} onClick={() => send(t)}><Ic n={ic} />{l}</button>)}
        <button className={more ? 'act' : ''} onClick={() => setMore(m => !m)}><Ic n="more" />More</button>
      </div>
      {more && <History />}
      <div className="lv"><div><Ic n="fuel" s={22} /><span>Fuel<b>{st?.fuel ?? '–'}%</b><div className="bar"><i style={{ width: (st?.fuel || 0) + '%', background: '#2a7bff' }} /></div></span></div>
        <div><Ic n="batt" s={22} /><span>Battery<b>{st?.battery ?? '–'}%</b><div className="bar"><i style={{ width: (st?.battery || 0) + '%', background: '#2fd27a' }} /></div></span></div></div>
    </>}
    {tab === 'status' && <><div className="panel" style={{ display: 'grid', gap: 8 }}>
      {[['Doors', st && (st.locked ? 'Locked' : 'Unlocked')], ['Engine', st && (st.engine ? 'Running' : 'Off')], ['Lights', st && (st.headlights ? 'On' : 'Off')], ['Trunk', st && (st.trunk ? 'Open' : 'Closed')], ['Windows', st && (st.windows ? 'Open' : 'Closed')], ['Speed', st && st.speed + ' km/h'], ['Gear', st?.gear], ['Server link', conn ? 'Live' : 'Down'], ['Vehicle display', pres.display ? 'Online' : 'Offline']].map(([k, v]) => <div key={k} className="kv"><span className="dim">{k}</span><b>{v ?? '–'}</b></div>)}</div><History /></>}
    {tab === 'settings' && <div className="panel" style={{ display: 'grid', gap: 12 }}><b>Settings</b><button onClick={() => setMute(m => { setMuted(!m); return !m; })}>{mute ? 'Sound off' : 'Sound on'}</button></div>}
    {tab === 'security' && <div className="panel" style={{ display: 'grid', gap: 12 }}><b>Security</b><div className="dim">This device is the digital key for one vehicle session. Its key was single-use and is no longer valid.</div><button onClick={onExit}>Disconnect this key</button></div>}

    <nav className="nav">{[['home', 'Home', 'home'], ['status', 'Status', 'status'], ['settings', 'Settings', 'settings'], ['security', 'Security', 'shield']].map(([k, l, ic]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Ic n={ic} s={22} />{l}</button>)}</nav>
  </div>;
}
