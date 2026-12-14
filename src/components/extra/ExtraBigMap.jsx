// CargoExtra – harta mare de pe pagina principală: toate traseele active și toate coletele deschise.
// Date publice, rotunjite pe server; NU există poziția în timp real a șoferilor. Etichetele se construiesc cu textContent.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (cls, glyph, selected) => {
  const el = document.createElement('span');
  el.className = `cx-pin ${cls}${selected ? ' sel' : ''}`;
  el.textContent = glyph;
  return L.divIcon({ className: '', html: el, iconSize: [34, 34], iconAnchor: [17, 17] });
};
const tip = (text) => { const el = document.createElement('span'); el.textContent = text; return el; };
const r5 = (x) => Math.round(x * 1e5) / 1e5;

/**
 * routes: rute publice ({ id, path, fromCity, toCity, freeWeightKg, maxWeightKg, routeSource })
 * parcels: colete publice ({ id, fromLat, fromLon, toLat, toLon, fromCity, toCity })
 * selected: { kind: 'route' | 'parcel', id } | null; onSelect(kind, id); onBounds({ s, w, n, e })
 * focus: { lat, lon, ts } – centrare la cererea utilizatorului; userPos: [lat, lon] (doar în memorie)
 * fitPoints + fitKey: încadrarea hărții când se schimbă fitKey
 */
export default function ExtraBigMap({ routes = [], parcels = [], selected = null, onSelect, onBounds, focus = null, userPos = null, fitPoints = [], fitKey = '', label = 'Harta CargoExtra: trasee și colete' }) {
  const el = useRef(null), map = useRef(null), layer = useRef(null), userLayer = useRef(null);
  const cb = useRef({}); cb.current = { onSelect, onBounds };
  const fit = useRef(fitPoints); fit.current = fitPoints;

  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false, fadeAnimation: false, markerZoomAnimation: false, zoomControl: true });
    map.current = m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    userLayer.current = L.layerGroup().addTo(m);
    m.setView([47, 15], 4);
    const emit = () => { const b = m.getBounds(); cb.current.onBounds?.({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }); };
    m.on('moveend', emit);
    emit();
    const t = setTimeout(() => { if (map.current === m) m.invalidateSize({ animate: false }); }, 50);
    return () => { clearTimeout(t); map.current = null; m.off(); m.stop(); m.remove(); };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !fit.current.length) return;
    m.fitBounds(fit.current, { padding: [30, 30], maxZoom: 7, animate: false });
  }, [fitKey]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    layer.current.clearLayers();
    const css = getComputedStyle(document.documentElement);
    const blue = css.getPropertyValue('--primary').trim() || '#1d5cff';
    const amber = css.getPropertyValue('--amber').trim() || '#b54708';
    for (const r of routes) {
      if (!r.path || r.path.length < 2) continue;
      const isSel = selected?.kind === 'route' && selected.id === r.id;
      const free = +r.maxWeightKg > 0 && r.freeWeightKg != null ? Math.max(0, Math.min(1, +r.freeWeightKg / +r.maxWeightKg)) : 0.6;
      const select = () => cb.current.onSelect?.('route', r.id);
      L.polyline(r.path, { color: blue, weight: isSel ? 6 : 3, opacity: isSel ? 1 : 0.3 + 0.5 * free, dashArray: r.routeSource !== 'osrm' && !isSel ? '6 5' : null }).addTo(layer.current);
      const hit = L.polyline(r.path, { color: blue, weight: 18, opacity: 0 }).addTo(layer.current);
      hit.bindTooltip(tip(`${r.fromCity || 'nespecificat'} → ${r.toCity || 'nespecificat'}`), { sticky: true });
      hit.on('click', select);
      const start = r.path[0];
      L.marker(start, { icon: pin('cx-pin-route', '🚚', isSel), keyboard: false, zIndexOffset: isSel ? 1000 : 0 }).addTo(layer.current).on('click', select);
      if (isSel) L.circleMarker(r.path.at(-1), { radius: 6, color: '#fff', weight: 2, fillColor: blue, fillOpacity: 1 }).addTo(layer.current);
    }
    for (const p of parcels) {
      const from = [+p.fromLat, +p.fromLon], to = [+p.toLat, +p.toLon];
      if (!Number.isFinite(from[0]) || !Number.isFinite(from[1])) continue;
      const isSel = selected?.kind === 'parcel' && selected.id === p.id;
      const select = () => cb.current.onSelect?.('parcel', p.id);
      const mk = L.marker(from, { icon: pin('cx-pin-parcel', '📦', isSel), keyboard: false, zIndexOffset: isSel ? 1000 : 0 }).addTo(layer.current);
      mk.bindTooltip(tip(`${p.fromCity || 'nespecificat'} → ${p.toCity || 'nespecificat'}`));
      mk.on('click', select);
      if (isSel && Number.isFinite(to[0]) && Number.isFinite(to[1])) {
        L.polyline([from, to], { color: amber, weight: 2, opacity: 0.9, dashArray: '3 7' }).addTo(layer.current);
        L.circleMarker(to, { radius: 6, color: '#fff', weight: 2, fillColor: amber, fillOpacity: 1 }).addTo(layer.current).bindTooltip(tip(`Livrare · ${p.toCity || 'nespecificat'}`));
      }
    }
  }, [routes, parcels, selected]);

  useEffect(() => {
    const m = map.current;
    if (!m || !selected) return;
    const it = selected.kind === 'route' ? routes.find((r) => r.id === selected.id) : parcels.find((p) => p.id === selected.id);
    const pt = selected.kind === 'route' ? it?.path?.[0] : it && [+it.fromLat, +it.fromLon];
    if (pt && Number.isFinite(pt[0]) && !m.getBounds().contains(pt)) m.panTo(pt, { animate: false });
  }, [selected]); // eslint-disable-line

  useEffect(() => {
    const m = map.current;
    if (m && focus && Number.isFinite(focus.lat)) m.setView([focus.lat, focus.lon], 9, { animate: false });
  }, [focus]);

  useEffect(() => {
    if (!userLayer.current) return;
    userLayer.current.clearLayers();
    if (userPos) L.circleMarker([r5(userPos[0]), r5(userPos[1])], { radius: 8, color: '#fff', weight: 3, fillColor: '#2f66f0', fillOpacity: 1 }).addTo(userLayer.current).bindTooltip(tip('Tu ești aici (doar pe ecranul tău)'));
  }, [userPos]);

  return <div ref={el} className="cx-bigmap-canvas" role="application" aria-label={label} />;
}
