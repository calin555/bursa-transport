// Harta furnizorilor (Leaflet). Textul din popup se pune cu textContent: numele firmelor sunt introduse de utilizatori.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { kmText, MAP_KINDS } from '../logic';

const icon = (kinds, on) => { const c = kinds.map((k) => MAP_KINDS[k]?.[1] || '#64748b').slice(0, 4), d = on ? 26 : 20; return L.divIcon({ className: '', iconSize: [d, d], iconAnchor: [d / 2, d / 2], html: `<span style="display:block;width:${d}px;height:${d}px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.5);background:conic-gradient(${c.map((x, i) => `${x} ${i * 100 / c.length}% ${(i + 1) * 100 / c.length}%`).join(',')})"></span>` }); };
function popup(p) {
  const el = document.createElement('div'), add = (tag, text, css) => { const x = document.createElement(tag); x.textContent = text; x.style.cssText = css; el.append(x); return x; };
  add('b', p.name, 'display:block;font-size:14px'); if (p.plant) add('span', p.plant, 'display:block');
  add('span', p.kinds.map((k) => MAP_KINDS[k]?.[0] || k).join(', '), 'display:block;color:#5b6577'); if (p.km != null) add('span', kmText(p.km), 'display:block');
  add('a', 'Vezi firma', 'display:inline-block;margin-top:6px;font-weight:600').href = '#/firma/' + encodeURIComponent(p.id); return el;
}
export default function MapView({ points, center, radius, active, onPick }) {
  const el = useRef(null), map = useRef(null), layer = useRef(null), pick = useRef(onPick), marks = useRef(new Map());
  useEffect(() => { pick.current = onPick; });
  useEffect(() => {
    const m = L.map(el.current, { fadeAnimation: false, markerZoomAnimation: false, scrollWheelZoom: false }); map.current = m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    m.setView([45.9, 24.9], 6); layer.current = L.layerGroup().addTo(m); m.on('click', (e) => pick.current?.(e.latlng.lat, e.latlng.lng));
    const t = setTimeout(() => m.invalidateSize({ animate: false }), 60);
    return () => { clearTimeout(t); map.current = null; m.off(); m.stop(); m.remove(); };
  }, []);
  useEffect(() => {
    const m = map.current; if (!m) return; layer.current.clearLayers(); marks.current.clear();
    if (center) { L.circle([center.lat, center.lng], { radius: radius * 1000, color: '#f97316', weight: 2, fillOpacity: 0.06, interactive: false }).addTo(layer.current); L.circleMarker([center.lat, center.lng], { radius: 6, color: '#0b1120', fillColor: '#0b1120', fillOpacity: 1, interactive: false }).addTo(layer.current); }
    for (const p of points) { const k = L.marker([p.lat, p.lng], { icon: icon(p.kinds), title: p.name, alt: p.name }).addTo(layer.current).bindPopup(() => popup(p)); marks.current.set(p.id + (p.plant || ''), [k, p]); }
    if (center) m.fitBounds(L.latLng(center.lat, center.lng).toBounds(radius * 2000), { animate: false }); else if (points.length) m.fitBounds(points.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 10, animate: false });
  }, [points, center, radius]);
  useEffect(() => { for (const [id, [k, p]] of marks.current) { k.setIcon(icon(p.kinds, id === active)); if (id === active) k.openPopup(); } }, [active, points]);
  return <div ref={el} className="z-0 h-[52dvh] min-h-80 w-full overflow-hidden rounded-2xl border border-line-2 bg-surface-3 lg:h-[640px]" role="application" aria-label="Harta furnizorilor" />;
}
