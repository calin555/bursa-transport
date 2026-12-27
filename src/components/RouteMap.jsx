// Hartă Leaflet + tile-uri OpenStreetMap (fără cheie API). NU face rutare: linia este dreaptă,
// marcată explicit „distanță estimată”. Încărcat lazy ca să nu îngreuneze pachetul principal.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { coordsOf } from '../data/geo';

const dot = (color) => L.divIcon({ className: '', html: `<span style="display:block;width:12px;height:12px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.25)"></span>`, iconSize: [12, 12], iconAnchor: [6, 6] });

export default function RouteMap({ routes, onSelect, tall, label = 'Hartă rute' }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, fadeAnimation: false, markerZoomAnimation: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.setView([47, 15], 4);
    // panBy rămas programat (inerția după o glisare) poate rula după remove() → „t.classList” pe iPhone; îl facem inofensiv
    return () => { const m = map.current; map.current = null; m.off(); m.stop(); m.remove(); m.panBy = () => m; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layer.current.clearLayers();
    const pts = [];
    const css = getComputedStyle(document.documentElement);
    const blue = css.getPropertyValue('--brand').trim() || '#f97316';
    const green = css.getPropertyValue('--ok').trim() || '#10b981';
    for (const r of routes) {
      const a = coordsOf(r.from.city, r.from.country), b = coordsOf(r.to.city, r.to.country);
      if (!a || !b) continue;
      const approx = !a.exact || !b.exact;
      const line = L.polyline([a.pos, b.pos], { color: blue, weight: 2, opacity: .75, dashArray: approx ? '4 6' : '6 4' }).addTo(layer.current);
      const tip = `${r.from.city || r.from.country} → ${r.to.city || r.to.country}${r.label ? ' · ' + r.label : ''}<br><small>Linie dreaptă – distanță estimată${approx ? ', poziție aproximativă (centrul țării)' : ''}</small>`;
      line.bindTooltip(tip, { sticky: true });
      const ma = L.marker(a.pos, { icon: dot(green), keyboard: false }).addTo(layer.current).bindTooltip(tip);
      const mb = L.marker(b.pos, { icon: dot(blue), keyboard: false }).addTo(layer.current).bindTooltip(tip);
      if (onSelect) [line, ma, mb].forEach((x) => x.on('click', () => onSelect(r.id)));
      pts.push(a.pos, b.pos);
    }
    if (pts.length) m.fitBounds(pts, { padding: [24, 24], maxZoom: 7, animate: false });
    const t = setTimeout(() => { if (map.current === m) m.invalidateSize({ animate: false }); }, 50);
    return () => clearTimeout(t);
  }, [routes, onSelect]);

  return <div ref={el} className={`map z-0 w-full overflow-hidden bg-surface-3 ${tall ? 'tall h-[420px] max-sm:h-[300px]' : 'h-[340px] max-sm:h-[240px]'}`} role="img" aria-label={label} />;
}
