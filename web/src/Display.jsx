import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx, setMuted } from './audio.js';
import { Gauge, Roundel } from './Gauges.jsx';

const RANGES = [0, 45, 80, 115, 150, 190, 230, 270];
const VIEWS = { Front: [0, 1.3], Rear: [Math.PI, 1.3], Side: [Math.PI / 2, 1.4], '3/4': [0.7, 1.25], Top: [0.7, 0.06] };
const M = (c, m = 0.9, r = 0.25, extra = {}) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...extra });

// TEMPORARY PROCEDURAL ASSET: replace buildCar() with a GLTFLoader model (see README).
function buildCar() {
  const g = new THREE.Group(), box = (w, h, d, m, x, y, z, p = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
  const paint = M(0x0b2a5c, 0.95, 0.18), glassM = M(0x10161f, 0.2, 0.05, { transparent: true, opacity: 0.6 }), dark = M(0x050505, 0.3, 0.6);
  box(4.8, 0.5, 1.9, paint, 0, 0.6, 0); box(2.3, 0.5, 1.7, glassM, -0.25, 1.1, 0); box(2.0, 0.06, 1.6, paint, -0.25, 1.38, 0); box(0.5, 0.2, 1.3, dark, 2.38, 0.55, 0);
  box(0.06, 0.28, 0.5, dark, 2.4, 0.62, 0.35); box(0.06, 0.28, 0.5, dark, 2.4, 0.62, -0.35); // kidney grille
  const wheels = [[1.5, .9], [1.5, -.9], [-1.5, .9], [-1.5, -.9]].map(([x, z]) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, .3, 28), M(0x111111, .3, .7)); w.rotation.x = Math.PI / 2; w.position.set(x, .4, z); g.add(w);
    box(.1, .14, .14, M(0xe4002b, .5, .4), x + .2, .4, z > 0 ? z + .16 : z - .16); return w; });
  const hl = M(0xffffff, .2, .2, { emissive: 0x000000 }), head = [box(.1, .12, .5, hl, 2.42, .72, .7), box(.1, .12, .5, hl, 2.42, .72, -.7)];
  const tl = M(0x550000, .2, .3, { emissive: 0x330000 }); box(.08, .12, .55, tl, -2.42, .75, .72); box(.08, .12, .55, tl, -2.42, .75, -.72);
  const amber = M(0x333300, .1, .5, { emissive: 0x000000 }), blink = [[2.42, .55, .9], [2.42, .55, -.9], [-2.42, .55, .9], [-2.42, .55, -.9]].map(p => box(.1, .1, .1, amber, ...p));
  const doors = [1, -1].map(s => { const p = new THREE.Group(); p.position.set(.85, .85, s * .96); g.add(p); box(1.5, .6, .06, paint, -.75, 0, 0, p); return { p, s, handle: box(.2, .05, .04, M(0xff2040, 0, .5, { emissive: 0xaa0020 }), -1.2, .2, s * .04, p) }; });
  const trunk = new THREE.Group(); trunk.position.set(-1.5, 1.0, 0); g.add(trunk); box(1.0, .06, 1.8, paint, -.6, 0, 0, trunk);
  const spot = new THREE.SpotLight(0xdbe8ff, 0, 30, .5, .5); spot.position.set(2.4, .8, 0); spot.target.position.set(10, 0, 0); g.add(spot, spot.target);
  return { g, wheels, head, tl, blink, doors, trunk, glassM, spot, amber };
}

export default function Display({ sock, hello, session, onExit }) {
  const mount = useRef(); const view = useRef({ th: 0.7, ph: 1.25, r: 8 }); const goal = useRef(null);
  const intro = useRef({ t0: 0, done: false, fired: {} }); const lastInt = useRef(performance.now()); const [ov, setOv] = useState('tap'); const [ui, setUi] = useState(false);
  const st = useRef({ locked: true, engine: false, headlights: false, trunk: false, windows: false, speed: 0, rpm: 0, gear: 'P', fuel: 72, battery: 98, ...(hello.state || {}) });
  const [hud, setHud] = useState(st.current); const [toast, setToast] = useState(''); const [mute, setMute] = useState(false); const [fb, setFb] = useState(''); const keys = useRef({}); const flash = useRef(0); const horn = useRef(0);

  useEffect(() => {
    const el = mount.current; let ok = true, renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' }); } catch { setFb('WebGL is not available on this device.'); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050608); scene.fog = new THREE.Fog(0x050608, 14, 40);
    const cam = new THREE.PerspectiveCamera(45, 1, .1, 100);
    const hemi = new THREE.HemisphereLight(0x6a8cff, 0x05060a, .05); scene.add(hemi); const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(5, 8, 4); scene.add(key);
    const rim = new THREE.PointLight(0x2a7bff, 40, 20); rim.position.set(-5, 2, -4); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 64), M(0x0a0c10, .6, .35)); floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const car = buildCar(); scene.add(car.g);
    const N = 160, dp = new Float32Array(N * 3).map((_, i) => (i % 3 === 1 ? Math.random() * 5 : (Math.random() - .5) * 16));
    const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)), new THREE.PointsMaterial({ color: 0x8fb4ff, size: .035, transparent: true, opacity: .5 })); scene.add(dust);

    const size = () => { renderer.setSize(el.clientWidth, el.clientHeight); cam.aspect = el.clientWidth / el.clientHeight; cam.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
    let drag = null; const d = renderer.domElement;
    d.onpointerdown = e => { drag = [e.clientX, e.clientY]; goal.current = null; lastInt.current = performance.now(); }; d.onpointerup = () => (drag = null);
    d.onpointermove = e => { if (!drag || !intro.current.done) return; lastInt.current = performance.now(); view.current.th -= (e.clientX - drag[0]) * .008; view.current.ph = Math.min(1.5, Math.max(.05, view.current.ph - (e.clientY - drag[1]) * .008)); drag = [e.clientX, e.clientY]; };
    d.onwheel = e => { view.current.r = Math.min(14, Math.max(4, view.current.r + e.deltaY * .008)); };
    const kd = e => (keys.current[e.key.toLowerCase()] = true), ku = e => (keys.current[e.key.toLowerCase()] = false); addEventListener('keydown', kd); addEventListener('keyup', ku);

    let last = performance.now(), acc = 0, lastSend = 0, raf, prevSp = 0, da = 0;
    const sendState = () => { sock.volatile.emit('state', st.current); lastSend = performance.now(); setHud({ ...st.current }); };
    sendState();
    const loop = now => {
      raf = requestAnimationFrame(loop); const dt = Math.min(.05, (now - last) / 1000); last = now; const s = st.current;
      const I = intro.current, it = I.t0 ? (now - I.t0) / 1000 : 0;
      const ev = (k, t, f) => { if (I.t0 && it >= t && !I.fired[k]) { I.fired[k] = 1; f(); } };
      ev('hl', 3.0, () => sfx.click()); ev('eng', 4.0, () => sfx.launch()); ev('wh', 4.3, () => sfx.whoosh()); ev('ui', 7.6, () => setUi(true));
      if (I.t0 && !I.done && it >= 9.2) { I.done = true; view.current = { th: .7, ph: 1.25, r: 8 }; lastInt.current = now; }
      // --- simulation
      const up = keys.current.arrowup || keys.current.w, dn = keys.current.arrowdown || keys.current.s;
      if (s.engine) { s.speed = Math.max(0, s.speed + ((up ? 22 * (1 - s.speed / 280) : -2.5) - (dn ? 45 : 0)) * dt); } else s.speed = Math.max(0, s.speed - 12 * dt);
      const gi = Math.max(0, RANGES.findLastIndex(r => s.speed >= r)); const lo = RANGES[gi], hi = RANGES[gi + 1] ?? 300;
      const targetRpm = s.engine ? 750 + ((s.speed - lo) / (hi - lo)) * 5600 + (up ? 300 : 0) : 0; s.rpm += (targetRpm - s.rpm) * Math.min(1, dt * 6);
      s.fuel = Math.max(0, s.fuel - (s.engine ? 0.01 + s.speed * 0.0002 : 0) * dt); s.battery = Math.min(100, Math.max(5, s.battery + (s.engine ? 0.05 : s.headlights ? -0.02 : 0) * dt));
      s.gear = !s.engine ? 'P' : s.speed < 1 ? 'N' : String(gi + 1);
      car.wheels.forEach(w => (w.rotation.y -= s.speed / 3.6 * dt / .4));
      acc += dt; if ((s.engine || s.speed > 0) && now - lastSend > 250) sendState();
      // --- visuals
      const L = (a, b, k = 6) => a + (b - a) * Math.min(1, dt * k);
      car.doors.forEach(o => (o.handle.material.emissive.setHex(s.locked ? 0xaa0020 : 0x00aa55), o.handle.material.color.setHex(s.locked ? 0xff2040 : 0x20ff90)));
      car.trunk.rotation.z = L(car.trunk.rotation.z, s.trunk ? -.9 : 0, 5); car.glassM.opacity = L(car.glassM.opacity, s.windows ? .08 : .6, 4);
      const hl = I.t0 && !I.done ? (it < 3 ? 0 : it < 3.5 ? (Math.sin(it * 70) > 0 ? 1 : 0) : 1) : s.headlights ? 1 : 0; car.head.forEach(h => h.material.emissive.setHex(hl ? 0xffffff : 0)); car.spot.intensity = hl * 80;
      const brake = dn && s.speed > 0; car.tl.emissive.setHex(brake ? 0xff0000 : s.headlights ? 0x990000 : 0x330000);
      const fl = flash.current > now && Math.floor((flash.current - now) / 160) % 2 === 0; car.blink.forEach(b => b.material.emissive.setHex(fl ? 0xffaa00 : 0));
      car.g.position.y = horn.current > now ? Math.sin(now / 20) * .004 : s.engine ? Math.sin(now / 25) * (.001 + s.rpm * 4e-7) : 0;
      da += ((s.speed - prevSp) / Math.max(dt, .001) - da) * Math.min(1, dt * 4); prevSp = s.speed; car.g.rotation.z = L(car.g.rotation.z, Math.max(-.03, Math.min(.03, da * .0012)), 4);
      const pa = dust.geometry.attributes.position; for (let i = 0; i < N; i++) { pa.array[i * 3 + 1] += dt * .12; pa.array[i * 3] += Math.sin(now / 4000 + i) * dt * .05; if (pa.array[i * 3 + 1] > 5) pa.array[i * 3 + 1] = .2; } pa.needsUpdate = true;
      const v = view.current; let th, ph, r, ty = .1;
      if (!I.done) { const u = Math.min(1, Math.max(0, (it - 3.6) / 5.6)), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, r0 = 4.6 - .3 * Math.min(it / 3.6, 1);
        th = -.35 + 1.05 * e; ph = 1.52 - .27 * e; r = r0 + (8 - r0) * e; ty = .6 - .5 * e; }
      else { if (goal.current) { v.th += Math.atan2(Math.sin(goal.current[0] - v.th), Math.cos(goal.current[0] - v.th)) * Math.min(1, dt * 4); v.ph = L(v.ph, goal.current[1], 4); } else if (now - lastInt.current > 6000) v.th += dt * .06; th = v.th; ph = v.ph; r = v.r; }
      cam.position.set(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) + .6, r * Math.sin(ph) * Math.sin(th)); cam.lookAt(0, ty, 0);
      const lk = I.done ? 1 : Math.min(1, Math.max(0, (it - 3.2) / 4)), base = .06 + .94 * lk; hemi.intensity = .8 * base; key.intensity = 1.6 * base; rim.intensity = 40 * (.4 + .6 * lk); rim.position.set(6 * Math.cos(now / 3500), 2, 6 * Math.sin(now / 3500));
      if (acc > .1) { acc = 0; const sw = I.t0 && it > 7.8 && it < 9.6 ? Math.sin((it - 7.8) / 1.8 * Math.PI) : null;
        setHud({ ...s, speed: sw != null ? Math.round(sw * 330) : Math.round(s.speed), rpm: sw != null ? Math.round(sw * 8000) : Math.round(s.rpm), fuel: Math.round(s.fuel), battery: Math.round(s.battery) }); }
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);

    const onCmd = ({ type }, cb) => { // the display is authoritative: it validates, applies, then confirms
      const s = st.current; let err;
      switch (type) {
        case 'LOCK': if (s.engine || s.speed > 0) err = 'ENGINE_RUNNING'; else if (s.trunk) err = 'TRUNK_OPEN'; else { s.locked = true; sfx.lock(); flash.current = performance.now() + 640; } break;
        case 'UNLOCK': s.locked = false; sfx.unlock(); flash.current = performance.now() + 320; break;
        case 'START': if (s.locked) err = 'VEHICLE_LOCKED'; else if (s.engine) err = 'ALREADY_RUNNING'; else { s.engine = true; s.rpm = 200; sfx.start(); } break;
        case 'STOP': if (s.speed > 3) err = 'VEHICLE_MOVING'; else if (s.engine) { s.engine = false; sfx.stop(); } break;
        case 'HEADLIGHTS': s.headlights = !s.headlights; sfx.click(); break;
        case 'HORN': horn.current = performance.now() + 700; sfx.horn(); break;
        case 'TRUNK': if (s.locked) err = 'VEHICLE_LOCKED'; else { s.trunk = !s.trunk; sfx.click(); } break;
        case 'WINDOWS': if (s.locked) err = 'VEHICLE_LOCKED'; else { s.windows = !s.windows; sfx.click(); } break;
      }
      if (err) return cb({ ok: false, error: err }); sendState(); cb({ ok: true, state: { ...s, at: Date.now() } });
    };
    const onPres = p => setToast(p.controller ? 'CONTROLLER CONNECTED' : 'CONTROLLER DISCONNECTED');
    sock.on('command', onCmd); sock.on('presence', onPres);
    return () => { cancelAnimationFrame(raf); sock.off('command', onCmd); sock.off('presence', onPres); removeEventListener('resize', size); removeEventListener('keydown', kd); removeEventListener('keyup', ku); renderer.dispose(); el.innerHTML = ''; };
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const [now, setNow] = useState(new Date()); useEffect(() => { const t = setInterval(() => setNow(new Date()), 10000); return () => clearInterval(t); }, []);
  const [pres, setPres] = useState(hello.presence); useEffect(() => { sock.on('presence', setPres); return () => sock.off('presence', setPres); }, [sock]);
  const begin = () => { sfx.boom(); intro.current.t0 = performance.now(); setOv('logo'); setTimeout(() => setOv('out'), 2300); setTimeout(() => setOv('gone'), 3500); };
  const skip = () => { const I = intro.current; I.t0 -= 20000; I.fired = { hl: 1, eng: 1, wh: 1 }; setOv('gone'); };
  const rows = [['Doors', hud.locked ? 'Locked' : 'Unlocked', !hud.locked], ['Windows', hud.windows ? 'Open' : 'Closed', hud.windows], ['Trunk', hud.trunk ? 'Open' : 'Closed', hud.trunk], ['Lights', hud.headlights ? 'On' : 'Off', hud.headlights], ['Engine', hud.engine ? 'Running' : 'Off', hud.engine], ['Gear', hud.gear, false]];
  return <>
    <div className="stage" ref={mount} />
    {fb && <div className="panel" style={{ position: 'fixed', top: 90, left: 20, right: 20 }}>{fb}</div>}
    <div className={'ui' + (ui ? ' in' : '')}>
    <header className="topbar"><Roundel size={44} /><h1>BMW <span className="mstripe" /></h1>
      <span className="online"><i className={pres.controller ? 'on' : ''} />{pres.controller ? 'Controller connected' : 'Waiting for controller'}</span></header>
    {toast && <div className="toast">{toast}</div>}
    <aside className="side">{rows.map(([k, v, on]) => <div key={k}><span>{k}</span><b className={on ? 'g' : ''}>{v}</b></div>)}</aside>
    <div className="views">
      {Object.entries(VIEWS).map(([k, v]) => <button key={k} onClick={() => (goal.current = v)}>{k}</button>)}
      <button onClick={() => setMute(m => { setMuted(!m); return !m; })}>{mute ? 'Sound off' : 'Sound on'}</button>
      <button onClick={onExit}>Close session</button>
    </div>
    <section className="cluster">
      <div className="clock">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
      <Gauge value={hud.speed} max={330} step={30} unit="km/h" center={hud.speed} />
      <div className="mid"><div className="road"><div className="carico" /></div><div className="tagline">BMW M5 · Virtual Vehicle</div></div>
      <Gauge value={hud.rpm / 1000} max={8} step={1} red={6.5} unit="1/min x 1000" center={hud.gear} />
      <div className="levels">
        <div><span>Fuel</span><b>{hud.fuel}%</b><div className="bar"><i style={{ width: hud.fuel + '%', background: '#2a7bff' }} /></div></div>
        <div><span>Battery</span><b>{hud.battery}%</b><div className="bar"><i style={{ width: hud.battery + '%', background: '#2fd27a' }} /></div></div>
      </div>
    </section>
    <div className="keys">Engine on: ↑ / W accelerate · ↓ / S brake · drag to orbit</div>
    </div>
    <div className={'intro ' + ov}>
      {ov === 'tap' && <button className="pri tap" onClick={begin}>Start experience</button>}
      {ov === 'tap' && <small className="dim tapnote">Sound will play</small>}
      <div className="logo"><span className="mstripe wipe" /><h2>BMW M5</h2><p>Digital key · Virtual vehicle</p></div>
    </div>
    {ov !== 'tap' && !ui && <button className="skip" onClick={skip}>Skip</button>}
  </>;
}
