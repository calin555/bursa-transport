// CargoExtra – hartă Leaflet + OpenStreetMap: trasee (polilinii), colete (preluare → livrare), punct de întâlnire.
// Etichetele se construiesc cu textContent (nu HTML) – textele vin de la utilizatori.
// NU afișăm poziția în timp real a șoferului.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const dot = (color, size = 12) => {
  const el = document.createElement('span');
  Object.assign(el.style, { display: 'block', width: size + 'px', height: size + 'px', borderRadius: '50%', background: color, border: '2px solid #fff', boxShadow: '0 0 0 1px rgba(0,0,0,.25)' });
  return L.divIcon({ className: '', html: el, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
};
const tip = (text) => { const el = document.createElement('span'); el.textContent = text; return el; };

/**
 * routes: [{ id, path:[[lat,lon]], label, highlight, estimated }]
 * parcels: [{ id, from:[lat,lon], to:[lat,lon], label, compatible }]
 * meeting: [lat,lon] | null; onPick(lat, lon) – click pe hartă alege punctul de întâlnire
 */
export default function ExtraMap({ routes = [], parcels = [], meeting = null, onPick, onSelect, tall, label = 'Hartă CargoExtra' }) {
  const el = useRef(null), map = useRef(null), layer = useRef(null), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    map.current = L.map(el.current, { scrollWheelZoom: false, fadeAnimation: false, markerZoomAnimation: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.setView([47, 15], 4);
    map.current.on('click', (e) => pick.current?.(Math.round(e.latlng.lat * 1e5) / 1e5, Math.round(e.latlng.lng * 1e5) / 1e5));
    return () => { const m = map.current; map.current = null; m.off(); m.stop(); m.remove(); };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m) return undefined;
    layer.current.clearLayers();
    const css = getComputedStyle(document.documentElement);
    const blue = css.getPropertyValue('--primary').trim() || '#1d5cff';
    const green = css.getPropertyValue('--green').trim() || '#067647';
    const amber = css.getPropertyValue('--amber').trim() || '#b54708';
    const grey = '#98a2b3';
    const pts = [];
    for (const r of routes) {
      if (!r.path || r.path.length < 2) continue;
      const line = L.polyline(r.path, { color: r.highlight === false ? grey : blue, weight: r.highlight ? 4 : 3, opacity: .8, dashArray: r.estimated ? '6 5' : null }).addTo(layer.current);
      line.bindTooltip(tip((r.label || 'Traseu') + (r.estimated ? ' · traseu estimat' : '')), { sticky: true });
      if (onSelect) line.on('click', () => onSelect('route', r.id));
      pts.push(...r.path);
    }
    for (const p of parcels) {
      if (!p.from || !p.to) continue;
      const color = p.compatible === false ? grey : p.compatible ? green : amber;
      const l = L.polyline([p.from, p.to], { color, weight: 2, opacity: .7, dashArray: '2 6' }).addTo(layer.current);
      const a = L.marker(p.from, { icon: dot(color), keyboard: false }).addTo(layer.current).bindTooltip(tip('Preluare · ' + (p.label || '')));
      const b = L.marker(p.to, { icon: dot(color, 9), keyboard: false }).addTo(layer.current).bindTooltip(tip('Livrare · ' + (p.label || '')));
      if (onSelect) [l, a, b].forEach((x) => x.on('click', () => onSelect('parcel', p.id)));
      pts.push(p.from, p.to);
    }
    if (meeting) { L.marker(meeting, { icon: dot('#7a5af8', 16), keyboard: false }).addTo(layer.current).bindTooltip(tip('Punct de întâlnire propus')); pts.push(meeting); }
    if (pts.length) m.fitBounds(pts, { padding: [24, 24], maxZoom: 9, animate: false });
    const t = setTimeout(() => { if (map.current === m) m.invalidateSize({ animate: false }); }, 50);
    return () => clearTimeout(t);
  }, [routes, parcels, meeting, onSelect]);
  return <div ref={el} className={`map${tall ? ' tall' : ''}`} role="img" aria-label={label} />;
}
