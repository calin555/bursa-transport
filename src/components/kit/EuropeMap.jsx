import { memo, useMemo } from 'react';

// Hartă stilizată a Europei (SVG, fără servicii externe): nor de puncte pentru uscat + rute curbe animate.
// routes = [{ id, from: [lat, lon], to: [lat, lon], kind: 'load' | 'truck', label? }]
// Uscatul e aproximat din puncte-ancoră (lat, lon); scopul e decorativ, nu cartografic.
const LAND = [
  // Iberia
  [43.3, -8.4], [42, -8.6], [40.2, -8.5], [38.7, -9.1], [37.1, -8], [36.8, -4.4], [37.6, -1], [39.5, -0.4], [41.4, 2.2], [42.8, -1.6], [40.4, -3.7], [39, -6], [41.6, -4.7], [38.9, -3.5], [42.2, -5.6],
  // Franța, Benelux
  [48.4, -4.5], [47.2, -1.6], [45.8, -1], [43.6, 1.4], [43.3, 5.4], [44.8, -0.6], [45.8, 3.1], [46.6, 0.3], [48.9, 2.3], [49.5, 0.1], [50.6, 3.1], [48.6, 7.7], [47.3, 5], [45.2, 5.7], [51, 4.4], [52.4, 4.9], [53.2, 6.6],
  // Insulele Britanice
  [51.5, -0.1], [50.7, -3.5], [52.5, -1.9], [53.5, -2.2], [54.9, -2.9], [55.9, -3.2], [57.5, -4.2], [53.3, -6.3], [52.6, -8.6], [54.6, -5.9], [51.9, -8.5],
  // Germania, Alpi
  [53.6, 10], [52.5, 13.4], [51.3, 12.4], [50.1, 8.7], [48.8, 9.2], [48.1, 11.6], [49.5, 11.1], [51.2, 6.8], [52.4, 9.7], [54.3, 10.1], [47.4, 8.5], [46.6, 7.4], [47.3, 11.4], [47.1, 15.4], [48.2, 16.4],
  // Italia
  [45.5, 9.2], [45.4, 11], [45.1, 7.7], [44.4, 8.9], [44.5, 11.3], [43.8, 11.3], [43.1, 12.4], [41.9, 12.5], [41.1, 14.3], [40.9, 14.3], [41.1, 16.9], [40.6, 15.8], [39.3, 16.3], [38.1, 15.6], [37.5, 14], [38.1, 13.4], [37.1, 15.1], [40.1, 9], [39.2, 9.1],
  // Europa Centrală și de Est
  [50.1, 14.4], [49.2, 16.6], [48.7, 21.3], [48.1, 17.1], [47.5, 19], [46.3, 20.1], [47.5, 21.6], [52.2, 21], [50.1, 19.9], [51.1, 17], [52.4, 16.9], [54.4, 18.6], [53.1, 23.2], [51.2, 22.6], [53.9, 27.6], [52.1, 23.7], [50.5, 30.5], [49.8, 24], [48.5, 35], [46.5, 30.7], [47.8, 35.2], [50, 36.2], [49, 28.5], [51.5, 31.3], [54.7, 25.3], [56.9, 24.1], [59.4, 24.8], [55.7, 21.1],
  // România, Moldova
  [44.4, 26.1], [46.8, 23.6], [45.8, 21.2], [47.2, 27.6], [44.2, 28.6], [45.7, 25.6], [44.3, 23.8], [45.4, 28], [47.1, 21.9], [46.2, 21.3], [47.7, 26.3], [45.1, 24.4], [47, 28.9], [46.5, 25], [45.2, 27.4], [47.7, 23.6],
  // Balcani, Grecia, Turcia
  [44.8, 20.5], [45.8, 16], [46.1, 14.5], [43.9, 18.4], [43.5, 16.4], [42.6, 19], [42.7, 23.3], [42.1, 24.7], [43.2, 27.9], [43.9, 26], [42, 21.4], [41.3, 19.8], [40.6, 22.9], [39.6, 22.4], [38, 23.7], [37.4, 22], [41, 29], [40.2, 29.1], [39.9, 32.9], [38.4, 27.1], [37, 30.7], [40.6, 36], [38.7, 35.5],
  // Scandinavia, Danemarca
  [55.7, 12.6], [56.2, 9.5], [57.7, 12], [59.3, 18.1], [58.4, 15.6], [56.1, 13.6], [59.9, 10.8], [60.4, 5.3], [61.5, 10], [60.2, 24.9], [61.5, 23.8], [60.7, 15],
];

function MapSvg({ routes = [], width = 760, height = 520, box = [-11, 34, 35.5, 60.5], labels = true, dot = 1.25, step = 0.55, animate = true, align = 'xMidYMid' }) {
  const [lo0, lo1, la0, la1] = box;
  const X = (lo) => ((lo - lo0) / (lo1 - lo0)) * width;
  const Y = (la) => ((la1 - la) / (la1 - la0)) * height;
  const dots = useMemo(() => {
    const out = [];
    for (let lo = lo0; lo <= lo1; lo += step) for (let la = la0; la <= la1; la += step * 0.72) {
      const c = Math.cos((la * Math.PI) / 180);
      if (LAND.some(([a, b]) => Math.hypot((b - lo) * c, a - la) < 1.55)) out.push([X(lo), Y(la)]);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lo0, lo1, la0, la1, step, width, height]);
  const paths = routes.filter((r) => r.from && r.to).map((r, i) => {
    const x1 = X(r.from[1]), y1 = Y(r.from[0]), x2 = X(r.to[1]), y2 = Y(r.to[0]);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.22;
    return { ...r, i, x1, y1, x2, y2, d: `M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}` };
  });
  const cities = new Map();
  for (const p of paths) { cities.set(`${p.x1},${p.y1}`, [p.x1, p.y1, p.fromLabel]); cities.set(`${p.x2},${p.y2}`, [p.x2, p.y2, p.toLabel]); }
  const color = (k) => (k === 'truck' ? 'var(--color-emerald)' : 'var(--color-orange)');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={`${align} slice`} className="absolute inset-0 size-full" aria-hidden>
      <g fill="var(--land)">{dots.map(([x, y], i) => <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={dot} />)}</g>
      {paths.map((p) => (
        <g key={p.id || p.i}>
          <path d={p.d} fill="none" stroke={color(p.kind)} strokeWidth="6" opacity=".12" />
          <path d={p.d} className="route-line" stroke={color(p.kind)} style={animate ? undefined : { animation: 'none' }} />
        </g>
      ))}
      {[...cities.values()].map(([x, y, l], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="2.6" fill="var(--fg)" opacity=".85" />
          {labels && l && <text x={x + 6} y={y + 3.5} fontSize="10.5" fill="var(--muted-fg)" fontFamily="var(--font-sans)">{l}</text>}
        </g>
      ))}
      {animate && paths.map((p) => (
        <circle key={'t' + (p.id || p.i)} r="3.2" fill={color(p.kind)} stroke="var(--bg)" strokeWidth="1.5">
          <animateMotion dur={`${6 + (p.i % 5) * 1.7}s`} repeatCount="indefinite" begin={`-${p.i * 0.9}s`} path={p.d} />
        </circle>
      ))}
    </svg>
  );
}
export const EuropeMap = memo(MapSvg);
