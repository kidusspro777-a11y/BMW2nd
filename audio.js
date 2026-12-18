let ctx; export let muted = false; export const setMuted = m => (muted = m);
function c() { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
export function tone(f0, f1, dur, type = 'sine', vol = 0.08) {
  if (muted) return; try {
    const a = c(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
  } catch {}
}
export const sfx = {
  start: () => { tone(45, 130, 1.1, 'sawtooth', .12); setTimeout(() => tone(90, 80, .5, 'sawtooth', .05), 900); },
  stop: () => tone(120, 35, .8, 'sawtooth', .1),
  lock: () => { tone(900, 900, .08, 'square', .04); setTimeout(() => tone(900, 900, .08, 'square', .04), 140); },
  unlock: () => tone(700, 1200, .15, 'square', .04),
  horn: () => { tone(420, 420, .7, 'square', .06); tone(520, 520, .7, 'square', .05); },
  boom: () => { tone(70, 28, 1.2, 'sine', .22); tone(140, 40, .8, 'triangle', .08); },
  whoosh: () => tone(180, 1400, .9, 'sine', .035),
  launch: () => { tone(40, 150, 1.5, 'sawtooth', .13); setTimeout(() => tone(150, 360, .5, 'sawtooth', .07), 1100); setTimeout(() => tone(360, 110, .9, 'sawtooth', .05), 1500); },
  click: () => tone(1400, 900, .03, 'square', .02),
};
