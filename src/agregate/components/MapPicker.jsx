// Hartă Leaflet + OpenStreetMap (ca RouteMap din platformă), cu un punct care se poate muta. Încărcată doar în formulare.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (exact) => L.divIcon({ className: '', html: `<span style="display:block;width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${exact ? '#f97316' : '#94a3b8'};border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45)"></span>`, iconSize: [22, 22], iconAnchor: [11, 26] });

export default function MapPicker({ lat, lng, pinned, exact, onPick, readOnly }) {
  const el = useRef(null), map = useRef(null), marker = useRef(null), pick = useRef(onPick);
  useEffect(() => { pick.current = onPick; });
  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false, fadeAnimation: false, markerZoomAnimation: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    m.setView([45.9, 24.9], 6); map.current = m;
    if (!readOnly) m.on('click', (e) => pick.current?.(e.latlng.lat, e.latlng.lng));
    const t = setTimeout(() => m.invalidateSize({ animate: false }), 60);
    return () => { clearTimeout(t); map.current = null; marker.current = null; m.off(); m.stop(); m.remove(); };
  }, [readOnly]);
  useEffect(() => {
    const m = map.current; if (!m || lat == null || lng == null) return;
    if (!exact || readOnly) m.setView([lat, lng], pinned ? 13 : 9, { animate: false });
    if (!pinned) { marker.current?.remove(); marker.current = null; return; }
    if (!marker.current) {
      marker.current = L.marker([lat, lng], { draggable: !readOnly, autoPan: true }).addTo(m);
      marker.current.on('dragend', () => { const p = marker.current.getLatLng(); pick.current?.(p.lat, p.lng); });
    }
    marker.current.setLatLng([lat, lng]).setIcon(pin(exact || readOnly));
  }, [lat, lng, pinned, exact, readOnly]);
  return <div ref={el} className="z-0 h-64 w-full overflow-hidden rounded-xl border border-line-2 bg-surface-3 sm:h-80" role="application" aria-label="Hartă: alege punctul" />;
}
