const pt = (c, r, a) => [c + r * Math.cos(a), c + r * Math.sin(a)];
export function Roundel({ size = 44 }) {
  return <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden><circle cx="22" cy="22" r="21" fill="#05070b" stroke="#eef2f7" strokeWidth="2" />
    <path d="M22 8a14 14 0 0 1 14 14H22z M22 36A14 14 0 0 1 8 22h14z" fill="#2a7bff" /><path d="M22 8A14 14 0 0 0 8 22h14z M22 36a14 14 0 0 0 14-14H22z" fill="#eef2f7" /></svg>;
}
export function Gauge({ value, max, step, red, unit, center, size = 250 }) {
  const c = size / 2, R = c - 12, a0 = Math.PI * 0.75, sw = Math.PI * 1.5, ang = v => a0 + sw * Math.min(1, Math.max(0, v / max));
  const arc = (v1, v2, r) => { const [x1, y1] = pt(c, r, ang(v1)), [x2, y2] = pt(c, r, ang(v2)); return `M${x1} ${y1}A${r} ${r} 0 ${(v2 - v1) / max * sw > Math.PI ? 1 : 0} 1 ${x2} ${y2}`; };
  const ticks = []; for (let v = 0; v <= max + 0.001; v += step) { const [x1, y1] = pt(c, R - 8, ang(v)), [x2, y2] = pt(c, R, ang(v)), [lx, ly] = pt(c, R - 24, ang(v));
    ticks.push(<g key={v}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8fb4ff" strokeWidth="2" /><text x={lx} y={ly} fill="#eef2f7" fontSize="14" textAnchor="middle" dominantBaseline="middle">{v}</text></g>); }
  return <svg className="gauge-svg" viewBox={`0 0 ${size} ${size}`}>
    <circle cx={c} cy={c} r={R + 4} fill="rgba(6,10,18,.75)" stroke="#1e4fb3" strokeWidth="2" />
    <path d={arc(0, max, R - 2)} stroke="#173a80" strokeWidth="3" fill="none" />
    {red != null && <path d={arc(red, max, R - 2)} stroke="#e4002b" strokeWidth="5" fill="none" />}
    {ticks}<g style={{ transform: `rotate(${ang(value) * 180 / Math.PI}deg)`, transformOrigin: `${c}px ${c}px`, transition: 'transform .22s ease-out' }}><line x1={c} y1={c} x2={c + R - 34} y2={c} stroke="#2a7bff" strokeWidth="3" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 4px #2a7bff)' }} /></g>
    <circle cx={c} cy={c} r="5" fill="#2a7bff" />
    <text x={c} y={c + 52} textAnchor="middle" className="gc">{center}</text><text x={c} y={c + 78} textAnchor="middle" fill="#8a94a6" fontSize="13">{unit}</text>
  </svg>;
}
