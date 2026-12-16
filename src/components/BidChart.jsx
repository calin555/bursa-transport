// Evoluția ofertelor dintr-o licitație (SVG pur, fără bibliotecă). Sursa: jurnalul imuabil bid_events.
import { fmtDateTime, money } from './ui';

const PRICED = new Set(['placed', 'updated', 'book_now']);
const GONE = new Set(['withdrawn', 'rejected']);

export function bestSeries(events) {
  const asc = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const live = new Map();
  const out = [];
  for (const e of asc) {
    if (PRICED.has(e.event) && e.price != null) live.set(e.bidId, e.price);
    else if (GONE.has(e.event)) live.delete(e.bidId);
    else continue;
    const best = live.size ? Math.min(...live.values()) : null;
    out.push({ t: Date.parse(e.at), price: PRICED.has(e.event) ? e.price : null, best, proxy: e.source === 'proxy' });
  }
  return out;
}

export default function BidChart({ events, budget }) {
  const s = bestSeries(events);
  if (s.length < 1) return null;
  const W = 640, H = 180, P = { l: 52, r: 12, t: 10, b: 24 };
  const ts = s.map((p) => p.t);
  const vals = s.flatMap((p) => [p.price, p.best]).filter((v) => v != null).concat(budget ? [budget] : []);
  let t0 = Math.min(...ts), t1 = Math.max(...ts);
  if (t1 === t0) { t0 -= 3600e3; t1 += 3600e3; }
  let v0 = Math.min(...vals), v1 = Math.max(...vals);
  const pad = Math.max(20, (v1 - v0) * 0.12);
  v0 = Math.max(0, v0 - pad); v1 += pad;
  const x = (t) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - v0) / (v1 - v0)) * (H - P.t - P.b);
  const step = [];
  s.forEach((p, i) => {
    if (p.best == null) return;
    if (step.length) step.push(`L${x(p.t).toFixed(1)},${y(s[i - 1]?.best ?? p.best).toFixed(1)}`);
    step.push(`${step.length ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.best).toFixed(1)}`);
  });
  const ticks = [0, 0.5, 1].map((k) => v0 + (v1 - v0) * k);
  const last = s[s.length - 1];
  return (
    <figure className="m-0">
      <svg className="chart block h-auto w-full" viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Evoluția celei mai bune oferte: de la ${money(s.find((p) => p.best != null)?.best)} la ${money(last.best)}`}>
        <g className="grid stroke-line" strokeWidth="1">{ticks.map((v) => <line key={v} x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} />)}</g>
        <g className="axis fill-muted font-mono text-[10px]">
          {ticks.map((v) => <text key={v} x={P.l - 6} y={y(v) + 3} textAnchor="end">{Math.round(v).toLocaleString('ro-RO')}</text>)}
          <text x={P.l} y={H - 6}>{fmtDateTime(new Date(t0).toISOString())}</text>
          <text x={W - P.r} y={H - 6} textAnchor="end">{fmtDateTime(new Date(t1).toISOString())}</text>
        </g>
        {budget ? <line x1={P.l} x2={W - P.r} y1={y(budget)} y2={y(budget)} stroke="var(--faint)" strokeDasharray="3 4" /> : null}
        <path className="line fill-none stroke-orange" strokeWidth="2.25" strokeLinejoin="round" d={step.join(' ')} vectorEffect="non-scaling-stroke" />
        {s.filter((p) => p.price != null).map((p, i) => <circle key={i} className={`pt${p.proxy ? ' proxy' : ''} fill-surface ${p.proxy ? 'stroke-[#8b5cf6]' : 'stroke-brand'}`} strokeWidth="2" cx={x(p.t)} cy={y(p.price)} r="3.5" vectorEffect="non-scaling-stroke"><title>{money(p.price)} · {fmtDateTime(new Date(p.t).toISOString())}{p.proxy ? ' · automat' : ''}</title></circle>)}
      </svg>
      <figcaption className="hint mt-2 text-[12px] text-muted">Linia: cea mai bună ofertă activă în timp · puncte: oferte individuale (violet = licitare automată){budget ? ' · punctat: bugetul expeditorului' : ''}.</figcaption>
    </figure>
  );
}
